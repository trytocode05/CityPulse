import os
from io import BytesIO
from typing import Final

from PIL import Image

from app.schemas import BoundingBox, Detection, DetectionResponse

try:
    from ultralytics import YOLO
except ImportError:  # pragma: no cover - local dev can use mock mode without ultralytics
    YOLO = None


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
    "smoke": ("pollution", "HIGH"),
    "pollution": ("pollution", "MEDIUM"),
}

SEVERITY_RANK: Final[dict[str, int]] = {
    "LOW": 1,
    "MEDIUM": 2,
    "HIGH": 3,
    "CRITICAL": 4,
}


class IncidentDetector:
    def __init__(self) -> None:
        self.model_path = os.getenv("YOLO_MODEL_PATH", "").strip()
        self.mock_mode = os.getenv("AI_MOCK_MODE", "false").lower() == "true"
        self.confidence_threshold = float(os.getenv("AI_CONFIDENCE_THRESHOLD", "0.25"))
        self.model = None

        if not self.mock_mode and self.model_path and YOLO is not None:
            self.model = YOLO(self.model_path)

    def detect(self, image_bytes: bytes) -> DetectionResponse:
        image = Image.open(BytesIO(image_bytes)).convert("RGB")

        if self.model is None:
            return self._mock_detection(image)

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
                    confidence=confidence,
                    box=BoundingBox(x1=x1, y1=y1, x2=x2, y2=y2),
                )
            )

        return self._summarize(detections)

    def _mock_detection(self, image: Image.Image) -> DetectionResponse:
        width, height = image.size
        detection = Detection(
            label="pothole",
            category="pothole",
            severity="HIGH",
            confidence=0.82,
            box=BoundingBox(
                x1=width * 0.28,
                y1=height * 0.48,
                x2=width * 0.72,
                y2=height * 0.82,
            ),
        )
        return self._summarize([detection])

    def _summarize(self, detections: list[Detection]) -> DetectionResponse:
        if not detections:
            return DetectionResponse(
                category="other",
                severity="LOW",
                confidence=0,
                summary="No supported city incident was detected in this image.",
                detections=[],
            )

        primary = max(
            detections,
            key=lambda item: (SEVERITY_RANK[item.severity], item.confidence),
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
        )
