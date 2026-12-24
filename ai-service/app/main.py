from fastapi import FastAPI, File, HTTPException, Request, UploadFile

from app.detector import IncidentDetector, InvalidImageError
from app.schemas import BatchDetectionResponse, DetectionResponse, HealthResponse

MAX_IMAGE_BYTES = 16 * 1024 * 1024
MAX_BATCH_FILES = 5
SUPPORTED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}

app = FastAPI(title="CityPulse AI Detection Service", version="0.2.0")
detector = IncidentDetector()


def normalize_content_type(raw_content_type: str | None) -> str:
    if not raw_content_type:
        return ""
    mime = raw_content_type.split(";", 1)[0].strip().lower()
    if mime == "image/jpg":
        return "image/jpeg"
    return mime


def _validate_and_detect(content_type: str, image_bytes: bytes, filename: str | None = None) -> DetectionResponse:
    if content_type not in SUPPORTED_CONTENT_TYPES:
        raise HTTPException(status_code=400, detail="Only JPEG, PNG, and WEBP images are supported")

    if not image_bytes:
        raise HTTPException(status_code=400, detail="Image file is required")

    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image file is too large")

    try:
        return detector.detect(image_bytes, filename=filename)
    except InvalidImageError as exc:
        raise HTTPException(status_code=400, detail="Invalid or corrupt image file") from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Unable to run incident detection") from exc


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(
        status="UP",
        mode=detector.mode,
        modelVersion=detector.model_version,
        confidenceThreshold=detector.confidence_threshold,
    )


@app.post("/detect", response_model=DetectionResponse)
async def detect(request: Request, file: UploadFile | None = File(default=None)) -> DetectionResponse:
    if file is not None:
        content_type = normalize_content_type(file.content_type)
        filename = file.filename
        image_bytes = await file.read()
    else:
        content_type = normalize_content_type(request.headers.get("content-type"))
        filename = request.headers.get("x-filename")
        image_bytes = await request.body()

    return _validate_and_detect(content_type=content_type, image_bytes=image_bytes, filename=filename)


@app.post("/detect/batch", response_model=BatchDetectionResponse)
async def detect_batch(files: list[UploadFile] = File(default=[])) -> BatchDetectionResponse:
    if not files or len(files) > MAX_BATCH_FILES:
        raise HTTPException(
            status_code=400,
            detail=f"Provide between 1 and {MAX_BATCH_FILES} image files",
        )

    results: list[DetectionResponse] = []
    for upload in files:
        content_type = normalize_content_type(upload.content_type)
        image_bytes = await upload.read()
        results.append(
            _validate_and_detect(
                content_type=content_type,
                image_bytes=image_bytes,
                filename=upload.filename,
            )
        )

    return BatchDetectionResponse(results=results)
