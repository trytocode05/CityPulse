# CityPulse AI Detection Service

FastAPI service for YOLO-based civic incident detection.

## Purpose

This service receives an uploaded image and returns suggested CityPulse incident metadata:

- `category`: `pothole`, `flood`, `traffic`, `garbage`, `broken_infra`, `pollution`, or `other`
- `severity`: `LOW`, `MEDIUM`, `HIGH`, or `CRITICAL`
- object detections with confidence and bounding boxes

The Java backend remains the main backend. It calls this service through `POST /detect`.

## Run

```bash
cd ai-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8090
```

Neu muon chay YOLO that o local:

```bash
pip install -r requirements-yolo.txt
```

## Environment

```bash
YOLO_MODEL_PATH=D:\CityPulse\models\citypulse-yolo.pt
AI_MOCK_MODE=false
AI_CONFIDENCE_THRESHOLD=0.25
```

If `YOLO_MODEL_PATH` is not provided or `AI_MOCK_MODE=true`, the service returns a deterministic fallback prediction so the frontend and Java backend can still be tested.

## Docker build nhanh cho dev

Mac dinh Docker dev chi cai dependency nhe va chay `AI_MOCK_MODE=true`, nen build nhanh hon rat nhieu.

Neu can build kem YOLO that trong Docker:

```bash
INSTALL_YOLO=true
AI_MOCK_MODE=false
YOLO_MODEL_PATH=/models/citypulse-yolo.pt
```
