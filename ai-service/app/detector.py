import hashlib
import logging
import os
import re
import time
from io import BytesIO
from typing import Final, Literal

from PIL import Image, ImageStat, UnidentifiedImageError

from app.schemas import BoundingBox, Detection, DetectionResponse

try:
    from ultralytics import YOLO
except ImportError:  # pragma: no cover - local dev can use mock mode without ultralytics
    YOLO = None

logger = logging.getLogger(__name__)


class InvalidImageError(ValueError):
    """Raised when uploaded bytes cannot be decoded as a valid image."""


LABEL_MAP: Final[dict[str, tuple[str, str]]] = {
    "pothole": ("pothole", "HIGH"),
    "road_pothole": ("pothole", "HIGH"),
    "flood": ("flood", "CRITICAL"),
    "flooding": ("flood", "CRITICAL"),
    "traffic_jam": ("traffic", "HIGH"),
    "congestion": ("traffic", "HIGH"),
    "garbage": ("garbage", "MEDIUM"),
    "trash": ("garbage", "MEDIUM"),
    "broken_streetlight": ("broken_infra", "MEDIUM"),
    "damaged_road": ("broken_infra", "HIGH"),
    "broken_infra": ("broken_infra", "MEDIUM"),
    "fallen_tree": ("broken_infra", "HIGH"),
    "smoke": ("pollution", "HIGH"),
    "pollution": ("pollution", "MEDIUM"),
    "other": ("other", "LOW"),
}

SEVERITY_RANK: Final[dict[str, int]] = {
    "LOW": 1,
    "MEDIUM": 2,
    "HIGH": 3,
    "CRITICAL": 4,
}

# Ordered keyword hints (supports English and non-accented Vietnamese tokens)
FILENAME_HINTS: Final[list[tuple[tuple[str, ...], str, str, str]]] = [
    (("flood", "ngap", "water", "nuoc", "lut"), "flood", "flood", "CRITICAL"),
    (("garbage", "rac", "trash", "waste", "dump"), "garbage", "garbage", "MEDIUM"),
    (("tree", "cay"), "fallen_tree", "broken_infra", "HIGH"),
    (("streetlight", "light", "den", "broken", "infra", "pole", "wire"), "broken_streetlight", "broken_infra", "MEDIUM"),
    (("traffic", "ket", "jam", "congestion", "giao_thong"), "traffic_jam", "traffic", "HIGH"),
    (("smoke", "khoi", "pollution", "o_nhiem", "dust", "bui"), "smoke", "pollution", "HIGH"),
    (("pothole", "oga", "o_ga", "hole", "asphalt"), "pothole", "pothole", "HIGH"),
    (("other", "khac"), "other", "other", "LOW"),
]

MOCK_PALETTE_CATEGORIES: Final[list[tuple[str, str, str]]] = [
    ("pothole", "pothole", "HIGH"),
    ("flood", "flood", "CRITICAL"),
    ("garbage", "garbage", "MEDIUM"),
    ("broken_streetlight", "broken_infra", "MEDIUM"),
    ("traffic_jam", "traffic", "HIGH"),
    ("smoke", "pollution", "HIGH"),
    ("other", "other", "LOW"),
]


def _clamp_box(x1: float, y1: float, x2: float, y2: float, width: int, height: int) -> BoundingBox:
    max_x = float(max(width, 1))
    max_y = float(max(height, 1))
    cx1 = max(0.0, min(float(x1), max_x))
    cy1 = max(0.0, min(float(y1), max_y))
    cx2 = max(0.0, min(float(x2), max_x))
    cy2 = max(0.0, min(float(y2), max_y))
    if cx2 < cx1:
        cx1, cx2 = cx2, cx1
    if cy2 < cy1:
        cy1, cy2 = cy2, cy1
    return BoundingBox(
        x1=round(cx1, 2),
        y1=round(cy1, 2),
        x2=round(cx2, 2),
        y2=round(cy2, 2),
    )


class IncidentDetector:
    def __init__(self) -> None:
        self.model_path = os.getenv("YOLO_MODEL_PATH", "").strip()
        self.mock_mode = os.getenv("AI_MOCK_MODE", "false").strip().lower() == "true"
        raw_threshold = float(os.getenv("AI_CONFIDENCE_THRESHOLD", "0.25"))
        self.confidence_threshold = max(0.0, min(1.0, raw_threshold))
        self.model = None

        if not self.mock_mode and self.model_path:
            if YOLO is None:
                logger.warning("YOLO_MODEL_PATH is set but ultralytics is not installed; falling back to mock mode.")
            elif not os.path.exists(self.model_path):
                logger.warning("YOLO model file not found at %s; falling back to mock mode.", self.model_path)
            else:
                try:
                    self.model = YOLO(self.model_path)
                except Exception as exc:  # pragma: no cover - defensive guard around external weights
                    logger.warning("Failed to load YOLO model from %s (%s); falling back to mock mode.", self.model_path, exc)
                    self.model = None

    @property
    def is_mock_mode(self) -> bool:
        return self.mock_mode or self.model is None

    @property
    def mode(self) -> Literal["mock", "yolo"]:
        return "mock" if self.is_mock_mode else "yolo"

    @property
    def model_version(self) -> str:
        if self.is_mock_mode:
            return os.getenv("AI_MOCK_MODEL_VERSION", "citypulse-mock-v1")
        return os.getenv("AI_MODEL_VERSION", os.path.basename(self.model_path) or "citypulse-yolo-v1")

    def detect(self, image_bytes: bytes, filename: str | None = None) -> DetectionResponse:
        started_at = time.perf_counter()
        image = self._decode_image(image_bytes)
        width, height = image.size

        if self.is_mock_mode:
            detections = self._mock_detections(image, image_bytes, filename)
            inference_ms = max(1, int(round((time.perf_counter() - started_at) * 1000)))
            return self._summarize(
                detections=detections,
                width=width,
                height=height,
                inference_ms=inference_ms,
                mock_mode=True,
            )

        result = self.model.predict(image, conf=self.confidence_threshold, verbose=False)[0]
        detections: list[Detection] = []
        names = result.names

        for box in result.boxes:
            confidence = float(box.conf[0])
            if confidence < self.confidence_threshold:
                continue

            label = str(names[int(box.cls[0])]).lower().strip()
            category, severity = LABEL_MAP.get(label, ("other", "LOW"))
            x1, y1, x2, y2 = [float(value) for value in box.xyxy[0].tolist()]
            detections.append(
                Detection(
                    label=label,
                    category=category,
                    severity=severity,
                    confidence=round(max(0.0, min(1.0, confidence)), 4),
                    box=_clamp_box(x1, y1, x2, y2, width, height),
                )
            )

        inference_ms = max(1, int(round((time.perf_counter() - started_at) * 1000)))
        return self._summarize(
            detections=detections,
            width=width,
            height=height,
            inference_ms=inference_ms,
            mock_mode=False,
        )

    def _decode_image(self, image_bytes: bytes) -> Image.Image:
        if not image_bytes:
            raise InvalidImageError("Image bytes cannot be empty")
        try:
            with Image.open(BytesIO(image_bytes)) as opened:
                opened.load()
                rgb = opened.convert("RGB")
        except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
            raise InvalidImageError("Invalid or corrupt image file") from exc

        if rgb.width <= 0 or rgb.height <= 0:
            raise InvalidImageError("Image dimensions must be positive")
        return rgb

    def _match_filename_hint(self, filename: str | None) -> tuple[str, str, str] | None:
        if not filename:
            return None
        stem = os.path.splitext(filename.strip().lower())[0]
        alpha_tokens = re.findall(r"[a-z]+", stem)
        if not alpha_tokens:
            return None
        token_set = set(alpha_tokens)
        joined = "_".join(alpha_tokens)
        for keywords, label, category, severity in FILENAME_HINTS:
            for kw in keywords:
                if "_" in kw:
                    if kw in joined:
                        return (label, category, severity)
                elif kw in token_set or (len(kw) >= 5 and kw in joined):
                    return (label, category, severity)
        return None

    def _classify_by_image_heuristics(self, image: Image.Image, digest: bytes) -> tuple[str, str, str]:
        sample = image.resize((32, 32))
        stat = ImageStat.Stat(sample)
        r, g, b = stat.mean[:3]
        brightness = (r + g + b) / 3.0
        chroma = max(r, g, b) - min(r, g, b)

        if b > r + 25 and b > g + 10:
            return ("flood", "flood", "CRITICAL")
        if g > r + 20 and g > b + 20:
            return ("fallen_tree", "broken_infra", "HIGH")
        if r > b + 35 and r > g + 15:
            return ("traffic_jam", "traffic", "HIGH")
        if brightness < 65 and chroma < 25:
            return ("pothole", "pothole", "HIGH")
        if brightness > 195 and chroma < 20:
            return ("smoke", "pollution", "HIGH")

        return MOCK_PALETTE_CATEGORIES[digest[0] % len(MOCK_PALETTE_CATEGORIES)]

    def _mock_detections(
        self,
        image: Image.Image,
        image_bytes: bytes,
        filename: str | None = None,
    ) -> list[Detection]:
        width, height = image.size
        digest = hashlib.sha256(image_bytes).digest()

        hint = self._match_filename_hint(filename)
        if hint is not None:
            label, category, severity = hint
        else:
            label, category, severity = self._classify_by_image_heuristics(image, digest)

        if category == "other":
            confidence = round(0.52 + (digest[1] / 255.0) * 0.14, 2)
        else:
            confidence = round(0.72 + (digest[1] / 255.0) * 0.22, 2)

        x_start_ratio = 0.12 + (digest[2] / 255.0) * 0.24
        y_start_ratio = 0.20 + (digest[3] / 255.0) * 0.28
        box_w_ratio = 0.28 + (digest[4] / 255.0) * 0.26
        box_h_ratio = 0.26 + (digest[5] / 255.0) * 0.24

        box = _clamp_box(
            width * x_start_ratio,
            height * y_start_ratio,
            width * (x_start_ratio + box_w_ratio),
            height * (y_start_ratio + box_h_ratio),
            width,
            height,
        )

        return [
            Detection(
                label=label,
                category=category,
                severity=severity,
                confidence=confidence,
                box=box,
            )
        ]

    def _summarize(
        self,
        detections: list[Detection],
        width: int,
        height: int,
        inference_ms: int,
        mock_mode: bool,
    ) -> DetectionResponse:
        if not detections:
            return DetectionResponse(
                category="other",
                severity="LOW",
                confidence=0.0,
                summary="No supported city incident was detected in this image.",
                detections=[],
                imageWidth=width,
                imageHeight=height,
                modelVersion=self.model_version,
                inferenceMs=inference_ms,
                mockMode=mock_mode,
            )

        primary = max(
            detections,
            key=lambda item: (SEVERITY_RANK.get(item.severity, 1), item.confidence),
        )
        summary = (
            f"Detected {primary.label} with {primary.confidence:.0%} confidence. "
            f"Suggested category: {primary.category}; severity: {primary.severity}."
        )
        return DetectionResponse(
            category=primary.category,
            severity=primary.severity,
            confidence=primary.confidence,
            summary=summary,
            detections=detections,
            imageWidth=width,
            imageHeight=height,
            modelVersion=self.model_version,
            inferenceMs=inference_ms,
            mockMode=mock_mode,
        )
