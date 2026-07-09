# CityPulse Mobile

React Native mobile client for CityPulse, built with Expo and designed around
the existing Spring Boot and FastAPI services.

## Why this route

This mobile app keeps the professional architecture:

- Phone handles camera, permissions, and location UX.
- Spring Boot stays the main API and auth layer.
- FastAPI YOLO stays server-side for detection.
- PostgreSQL remains the source of truth.

That gives you a real mobile app experience without forcing YOLO to run on the
device.

## Included flows

- Login and registration
- Camera capture or photo library selection
- YOLO detection via `POST /api/ai/detect`
- Incident submission via multipart `POST /api/incidents`
- Current location capture
- "My Reports" list for the signed-in user

## Run

Install dependencies:

```powershell
cd D:\CityPulse\citypulse-mobile
npm install
```

Start Expo:

```powershell
npm run start
```

## API base URL

Set `EXPO_PUBLIC_API_BASE_URL` when the app is not running against the local
emulator defaults:

```powershell
$env:EXPO_PUBLIC_API_BASE_URL="http://192.168.0.100:8080"
```

Notes:

- Android emulator default in code: `http://10.0.2.2:8080`
- iOS simulator default in code: `http://localhost:8080`
- Physical devices must use your machine's LAN IP

## Current scope

This scaffold is the mobile foundation, not the full parity app yet. Next
professional steps are:

1. Add stack/tab navigation and incident detail screens
2. Add map view and nearby incident browsing
3. Add push notifications and inbox sync
4. Add offline draft reports and upload retry
5. Add admin/official workflows if mobile ops is required
