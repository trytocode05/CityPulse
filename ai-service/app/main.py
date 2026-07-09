from fastapi import FastAPI, File, HTTPException, Request, UploadFile

from app.detector import IncidentDetector
from app.schemas import DetectionResponse

MAX_IMAGE_BYTES = 16 * 1024 * 1024
SUPPORTED_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}

app = FastAPI(title="CityPulse AI Detection Service", version="0.1.0")
detector = IncidentDetector()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "UP"}


@app.post("/detect", response_model=DetectionResponse)
async def detect(request: Request, file: UploadFile | None = File(default=None)) -> DetectionResponse:
    if file is not None:
        content_type = file.content_type
        image_bytes = await file.read()
    else:
        content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
        image_bytes = await request.body()

    if content_type not in SUPPORTED_CONTENT_TYPES:
        raise HTTPException(status_code=400, detail="Only JPEG, PNG, and WEBP images are supported")

    if not image_bytes:
        raise HTTPException(status_code=400, detail="Image file is required")

    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image file is too large")

    try:
        return detector.detect(image_bytes)
    except Exception as exc:
        raise HTTPException(status_code=500, detail="Unable to run incident detection") from exc
