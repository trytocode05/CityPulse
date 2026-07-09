# CityPulse

CityPulse is a civic incident reporting platform for city issues such as potholes, flooding, garbage, broken infrastructure, traffic congestion, and pollution.

The project now uses a Java-first backend, a Next.js frontend, PostgreSQL/PostGIS, and an optional YOLO AI detection service.

## Current Architecture

- `backend/`: Java 21 Spring Boot API with JWT auth, RBAC, incidents, votes, comments, dashboard, media storage, notifications, and AI bridge endpoints.
- `citypulse-app/`: Next.js 16 frontend with landing page, authenticated city map, report flow, incident details, dashboard, admin queue, and notification inbox.
- `citypulse-mobile/`: React Native Expo mobile client with camera capture, location, AI detection, and report submission flows.
- `ai-service/`: FastAPI YOLO service. It can run in mock mode for demos or with a real `.pt` model via `YOLO_MODEL_PATH`.
- `tools/`: local tooling such as portable Maven.

## Implemented MVP Features

- Authentication: register, login, persistent JWT session.
- Guest landing page separated from the authenticated map app.
- Authenticated city map centered on user location after browser permission.
- Public incident feed with map markers.
- Incident reporting with image upload, browser geolocation, and AI category/severity suggestions.
- Java media storage for incident images under `/uploads/**`.
- YOLO bridge: frontend -> Java backend -> AI service.
- Community voting with automatic confirmation threshold.
- Comments and status history.
- Notifications for new incidents, comments, votes, confirmations, assignments, and status changes.
- Dashboard analytics: stats, trends, district breakdown.
- Admin operations: status management, assignment, user/role administration support.

## Run Locally

### Fast start for daily dev

Neu ban khong muon nho qua nhieu lenh, dung script 1-lenh:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\dev-start.ps1
```

Mo them mobile Expo:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\dev-start.ps1 -WithMobile
```

Xem trang thai cac service:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\dev-status.ps1
```

Script se tu dong:

- mo `postgres` va `ai-service` bang Docker
- seed admin dev
- mo backend Spring Boot tren `8080`
- mo frontend Next.js tren `3000`
- mo mobile Expo tren `8081` neu ban bat `-WithMobile`

Start PostgreSQL and the optional AI service:

```powershell
cd D:\CityPulse\backend
docker compose up -d postgres ai-service
```

Luu y:

- build Docker dev mac dinh cua `ai-service` da bo qua `ultralytics`, nen nhanh hon nhieu
- khi can YOLO that, set them `INSTALL_YOLO=true` truoc khi `docker compose up --build`

Run the Java backend:

```powershell
cd D:\CityPulse\backend
$env:ADMIN_EMAIL="admin@citypulse.local"
$env:ADMIN_PASSWORD="Admin12345!"
$env:ADMIN_FULL_NAME="CityPulse Admin"
$env:AI_DETECTION_SERVICE_URL="http://localhost:8090"
D:\CityPulse\tools\apache-maven-3.9.9\bin\mvn.cmd spring-boot:run
```

Run the frontend:

```powershell
cd D:\CityPulse\citypulse-app
npm install
npm run dev
```

Open:

- Frontend: `http://localhost:3000`
- Backend health: `http://localhost:8080/actuator/health`
- AI service health: `http://localhost:8090/health`

## Demo Accounts

Seeded admin, if the environment above is used:

- Email: `admin@citypulse.local`
- Password: `Admin12345!`

You can also register a normal citizen account from the UI.

## YOLO Model

Mock mode works without a trained model. To use a real YOLO model:

```powershell
$env:AI_MOCK_MODE="false"
$env:YOLO_MODEL_PATH="D:\CityPulse\models\citypulse-yolo.pt"
```

The model labels are mapped in `ai-service/app/detector.py`.

## Verification

```powershell
cd D:\CityPulse\backend
D:\CityPulse\tools\apache-maven-3.9.9\bin\mvn.cmd test

cd D:\CityPulse\citypulse-app
npm run lint

cd D:\CityPulse
python -c "import ast, pathlib; [ast.parse(path.read_text(encoding='utf-8')) for path in pathlib.Path(r'D:\CityPulse\ai-service\app').glob('*.py')]; print('python syntax ok')"
```

## Remaining Production Work

- Replace local media storage with S3-compatible object storage.
- Add WebSocket/SSE realtime delivery on top of the current persistent notification inbox.
- Train and evaluate a real CityPulse YOLO model with Vietnamese urban incident data.
- Add richer admin bulk actions, export, and advanced filtering.
- Expand backend integration tests around media, notifications, and AI bridge.
