# CityPulse AI Detection Service

FastAPI service for YOLO-based and deterministic mock civic incident detection.

## Endpoints

- `GET /health`: Returns `{ status, mode, modelVersion, confidenceThreshold }`.
- `POST /detect`: Accepts multipart `file` or raw image bytes (`image/jpeg`, `image/jpg`, `image/png`, `image/webp`; max 16MB) and returns `category`, `severity`, `confidence`, `summary`, `detections` (with clamped `[x1, y1, x2, y2]` bounding boxes), `imageWidth`, `imageHeight`, `modelVersion`, `inferenceMs`, and `mockMode`.
- `POST /detect/batch`: Accepts 1–5 multipart `files` and returns `{ results: [...] }`.

Supported categories: `pothole`, `flood`, `traffic`, `garbage`, `broken_infra`, `pollution`, `other`.
Supported severities: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`.

The Java backend remains the main backend and calls this service through `POST /detect`.

## Run locally

```bash
cd ai-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8090
```

## Run tests

```bash
cd ai-service
.venv\Scripts\python.exe -m pytest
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

If `YOLO_MODEL_PATH` is not provided or `AI_MOCK_MODE=true`, the service runs in deterministic mock mode using filename hints and image color/byte heuristics so the web frontend, mobile app, and Java backend work out of the box without GPU weights.

## Docker build nhanh cho dev

Mac dinh Docker dev chi cai dependency nhe va chay `AI_MOCK_MODE=true`, nen build nhanh hon rat nhieu.

Neu can build kem YOLO that trong Docker:

```bash
INSTALL_YOLO=true
AI_MOCK_MODE=false
YOLO_MODEL_PATH=/models/citypulse-yolo.pt
```
