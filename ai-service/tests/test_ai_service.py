from io import BytesIO
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import main as main_module
from app.main import MAX_IMAGE_BYTES, app, detector


client = TestClient(app)


def make_image_bytes(
    fmt: str = "JPEG",
    size: tuple[int, int] = (320, 240),
    color: tuple[int, int, int] = (120, 120, 120),
) -> bytes:
    buf = BytesIO()
    Image.new("RGB", size, color=color).save(buf, format=fmt)
    return buf.getvalue()


def assert_boxes_clamped(payload: dict) -> None:
    width = payload["imageWidth"]
    height = payload["imageHeight"]
    assert width > 0
    assert height > 0
    for det in payload["detections"]:
        box = det["box"]
        assert 0.0 <= box["x1"] <= box["x2"] <= float(width)
        assert 0.0 <= box["y1"] <= box["y2"] <= float(height)


def test_health_endpoint() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "UP"
    assert data["mode"] == "mock"
    assert isinstance(data["modelVersion"], str) and data["modelVersion"]
    assert 0.0 <= data["confidenceThreshold"] <= 1.0


@pytest.mark.parametrize(
    ("fmt", "content_type", "filename"),
    [
        ("JPEG", "image/jpeg", "pothole_road.jpg"),
        ("JPEG", "image/jpg", "pothole_road.jpg"),
        ("JPEG", "IMAGE/JPEG; charset=utf-8", "pothole_road.jpg"),
        ("PNG", "IMAGE/PNG", "flood_street.png"),
        ("WEBP", "image/webp; boundary=abc", "garbage_bin.webp"),
    ],
)
def test_detect_supported_formats_and_content_type_normalization(
    fmt: str,
    content_type: str,
    filename: str,
) -> None:
    img_bytes = make_image_bytes(fmt=fmt, size=(400, 300))
    response = client.post(
        "/detect",
        files={"file": (filename, img_bytes, content_type)},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["imageWidth"] == 400
    assert data["imageHeight"] == 300
    assert data["mockMode"] is True
    assert isinstance(data["modelVersion"], str) and data["modelVersion"]
    assert isinstance(data["inferenceMs"], int) and data["inferenceMs"] >= 0
    assert 0.0 <= data["confidence"] <= 1.0
    assert len(data["detections"]) >= 1
    assert_boxes_clamped(data)


def test_detect_raw_body_with_x_filename_header() -> None:
    img_bytes = make_image_bytes(fmt="JPEG", size=(640, 480))
    response = client.post(
        "/detect",
        content=img_bytes,
        headers={
            "Content-Type": "IMAGE/JPG; charset=binary",
            "X-Filename": "ngap-duong-nguyen-hue.jpg",
        },
    )
    assert response.status_code == 200
    data = response.json()
    assert data["category"] == "flood"
    assert data["severity"] == "CRITICAL"
    assert data["imageWidth"] == 640
    assert data["imageHeight"] == 480
    assert_boxes_clamped(data)


def test_detect_rejects_unsupported_content_type() -> None:
    response = client.post(
        "/detect",
        files={"file": ("doc.pdf", b"%PDF-1.4", "application/pdf")},
    )
    assert response.status_code == 400


def test_detect_rejects_empty_payload() -> None:
    response = client.post(
        "/detect",
        files={"file": ("empty.jpg", b"", "image/jpeg")},
    )
    assert response.status_code == 400


def test_detect_rejects_corrupt_image_bytes_with_400() -> None:
    response = client.post(
        "/detect",
        files={"file": ("corrupt.jpg", b"not-a-valid-jpeg-payload", "image/jpeg")},
    )
    assert response.status_code == 400
    assert "Invalid or corrupt" in response.json()["detail"]


def test_detect_rejects_truncated_png_with_400() -> None:
    valid_png = make_image_bytes(fmt="PNG", size=(200, 200))
    truncated = valid_png[:24]
    response = client.post(
        "/detect",
        files={"file": ("truncated.png", truncated, "image/png")},
    )
    assert response.status_code == 400


def test_detect_rejects_oversized_image_with_413() -> None:
    oversized = b"x" * (MAX_IMAGE_BYTES + 1)
    response = client.post(
        "/detect",
        content=oversized,
        headers={"Content-Type": "image/jpeg"},
    )
    assert response.status_code == 413


@pytest.mark.parametrize(
    ("filename", "expected_category"),
    [
        ("flood_zone.jpg", "flood"),
        ("ngap_duong.jpg", "flood"),
        ("garbage_pile.png", "garbage"),
        ("rac_thai.jpg", "garbage"),
        ("broken_light.jpg", "broken_infra"),
        ("fallen_tree.png", "broken_infra"),
        ("traffic_jam.jpg", "traffic"),
        ("smoke_factory.png", "pollution"),
        ("pothole_main.jpg", "pothole"),
        ("oga_he_pho.jpg", "pothole"),
        ("other_issue.jpg", "other"),
    ],
)
def test_mock_mode_filename_hints_cover_all_categories(filename: str, expected_category: str) -> None:
    img_bytes = make_image_bytes(fmt="JPEG", size=(300, 200), color=(140, 140, 140))
    response = client.post(
        "/detect",
        files={"file": (filename, img_bytes, "image/jpeg")},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["category"] == expected_category
    assert len(data["detections"]) == 1
    assert_boxes_clamped(data)


def test_mock_mode_color_heuristics_and_no_false_token_match() -> None:
    # Default generic filename used by backend should NOT falsely match "den" in "incident"
    blue_img = make_image_bytes(fmt="PNG", size=(256, 256), color=(20, 90, 210))
    res_blue = client.post(
        "/detect",
        files={"file": ("incident-image.png", blue_img, "image/png")},
    )
    assert res_blue.status_code == 200
    assert res_blue.json()["category"] == "flood"

    green_img = make_image_bytes(fmt="PNG", size=(256, 256), color=(30, 175, 45))
    res_green = client.post(
        "/detect",
        files={"file": ("photo.png", green_img, "image/png")},
    )
    assert res_green.status_code == 200
    assert res_green.json()["category"] == "broken_infra"

    red_img = make_image_bytes(fmt="PNG", size=(256, 256), color=(215, 50, 40))
    res_red = client.post(
        "/detect",
        files={"file": ("photo.png", red_img, "image/png")},
    )
    assert res_red.status_code == 200
    assert res_red.json()["category"] == "traffic"

    dark_img = make_image_bytes(fmt="PNG", size=(256, 256), color=(35, 35, 35))
    res_dark = client.post(
        "/detect",
        files={"file": ("photo.png", dark_img, "image/png")},
    )
    assert res_dark.status_code == 200
    assert res_dark.json()["category"] == "pothole"

    hazy_img = make_image_bytes(fmt="PNG", size=(256, 256), color=(220, 222, 224))
    res_hazy = client.post(
        "/detect",
        files={"file": ("photo.png", hazy_img, "image/png")},
    )
    assert res_hazy.status_code == 200
    assert res_hazy.json()["category"] == "pollution"


def test_mock_mode_clamps_boxes_on_extreme_dimensions() -> None:
    for size in [(1, 1), (10, 10), (800, 32), (32, 800)]:
        img_bytes = make_image_bytes(fmt="PNG", size=size)
        response = client.post(
            "/detect",
            files={"file": ("pothole.png", img_bytes, "image/png")},
        )
        assert response.status_code == 200
        assert_boxes_clamped(response.json())


def test_mock_mode_is_deterministic() -> None:
    img_bytes = make_image_bytes(fmt="JPEG", size=(360, 240), color=(110, 115, 120))
    r1 = client.post("/detect", files={"file": ("sample.jpg", img_bytes, "image/jpeg")}).json()
    r2 = client.post("/detect", files={"file": ("sample.jpg", img_bytes, "image/jpeg")}).json()
    r1.pop("inferenceMs", None)
    r2.pop("inferenceMs", None)
    assert r1 == r2


def test_yolo_mode_clamps_boxes_and_filters_confidence(monkeypatch: pytest.MonkeyPatch) -> None:
    class FakeBox:
        def __init__(self, conf: float, cls_idx: int, xyxy: list[float]) -> None:
            self.conf = [conf]
            self.cls = [cls_idx]
            self.xyxy = [SimpleNamespace(tolist=lambda: xyxy)]

    class FakeModel:
        def predict(self, image, conf: float, verbose: bool = False):
            return [
                SimpleNamespace(
                    names={0: "pothole", 1: "flood"},
                    boxes=[
                        FakeBox(0.10, 0, [10.0, 10.0, 50.0, 50.0]),  # below threshold
                        FakeBox(0.88, 1, [-25.0, -10.0, 999.0, 888.0]),  # out of bounds
                    ],
                )
            ]

    monkeypatch.setattr(detector, "mock_mode", False)
    monkeypatch.setattr(detector, "model", FakeModel())
    monkeypatch.setattr(detector, "confidence_threshold", 0.25)

    health = client.get("/health").json()
    assert health["mode"] == "yolo"

    img_bytes = make_image_bytes(fmt="PNG", size=(200, 150))
    response = client.post("/detect", files={"file": ("road.png", img_bytes, "image/png")})
    assert response.status_code == 200
    data = response.json()
    assert data["mockMode"] is False
    assert data["category"] == "flood"
    assert len(data["detections"]) == 1
    assert data["detections"][0]["box"] == {"x1": 0.0, "y1": 0.0, "x2": 200.0, "y2": 150.0}
    assert_boxes_clamped(data)


def test_batch_detect_success_and_limits() -> None:
    files = [
        ("files", ("flood.jpg", make_image_bytes("JPEG", (200, 150)), "image/jpg")),
        ("files", ("rac.png", make_image_bytes("PNG", (300, 200)), "IMAGE/PNG")),
        ("files", ("traffic.webp", make_image_bytes("WEBP", (120, 120)), "image/webp")),
    ]
    response = client.post("/detect/batch", files=files)
    assert response.status_code == 200
    results = response.json()["results"]
    assert len(results) == 3
    assert [r["category"] for r in results] == ["flood", "garbage", "traffic"]
    for item in results:
        assert_boxes_clamped(item)


def test_batch_detect_empty_and_too_many_files() -> None:
    empty_res = client.post("/detect/batch")
    assert empty_res.status_code == 400

    img = make_image_bytes("PNG", (64, 64))
    six_files = [("files", (f"img_{i}.png", img, "image/png")) for i in range(6)]
    too_many_res = client.post("/detect/batch", files=six_files)
    assert too_many_res.status_code == 400


def test_batch_detect_rejects_corrupt_item_with_400() -> None:
    files = [
        ("files", ("ok.png", make_image_bytes("PNG", (64, 64)), "image/png")),
        ("files", ("bad.jpg", b"corrupt-bytes", "image/jpeg")),
    ]
    response = client.post("/detect/batch", files=files)
    assert response.status_code == 400


def test_batch_detect_rejects_oversized_item_with_413(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(main_module, "MAX_IMAGE_BYTES", 1024)
    img = make_image_bytes("PNG", (256, 256))
    if len(img) <= 1024:
        img = make_image_bytes("PNG", (1024, 1024))
    assert len(img) > 1024
    response = client.post(
        "/detect/batch",
        files=[("files", ("big.png", img, "image/png"))],
    )
    assert response.status_code == 413
