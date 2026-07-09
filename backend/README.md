# CityPulse Java Backend

Spring Boot backend for CityPulse civic incident reporting.

## Stack

- Java 21
- Spring Boot 3
- Spring Security + JWT
- Spring Data JPA
- PostgreSQL + PostGIS
- Flyway migrations

## Run

Install Maven, start PostgreSQL with a `citypulse` database, then run:

```bash
cd backend
mvn spring-boot:run
```

Default environment:

```bash
DATABASE_URL=jdbc:postgresql://localhost:5432/citypulse
DATABASE_USERNAME=citypulse
DATABASE_PASSWORD=citypulse
JWT_SECRET=change-this-development-secret-change-this-development-secret
CORS_ALLOWED_ORIGINS=http://localhost:3000
RATE_LIMIT_ENABLED=true
RATE_LIMIT_REQUESTS_PER_WINDOW=60
RATE_LIMIT_WINDOW_SECONDS=60
AI_DETECTION_ENABLED=true
AI_DETECTION_SERVICE_URL=http://localhost:8090
AI_DETECTION_TIMEOUT=20s
MEDIA_UPLOAD_DIR=uploads
MEDIA_PUBLIC_BASE_PATH=/uploads
```

## API

```txt
POST  /api/auth/register
POST  /api/auth/login
GET   /api/auth/me

GET   /api/incidents?status=&district=
GET   /api/incidents/mine
GET   /api/incidents/nearby?latitude=&longitude=&radiusMeters=
GET   /api/incidents/heatmap?gridSize=
POST  /api/incidents
GET   /api/incidents/{id}
GET   /api/incidents/{id}/history
PATCH /api/incidents/{id}/status

GET   /api/incidents/{id}/comments
POST  /api/incidents/{id}/comments
POST  /api/incidents/{id}/votes

GET   /api/dashboard/stats
GET   /api/dashboard/trends
GET   /api/dashboard/areas

POST  /api/ai/detect

GET   /api/notifications
GET   /api/notifications/summary
PATCH /api/notifications/{id}/read

GET   /api/admin/users
GET   /api/admin/users/assignable
PATCH /api/admin/users/{id}/role
PATCH /api/admin/incidents/{id}/assign
```

## Notes

- `GET /api/incidents`, `GET /api/incidents/{id}`, and `GET /api/incidents/{id}/comments` are public.
- `GET /api/incidents/{id}/history`, `GET /api/incidents/nearby`, and `GET /api/incidents/heatmap` are also public.
- `GET /api/incidents/mine` requires JWT and returns the current reporter's submissions.
- Incident responses now include `votes` and `comments` totals so the frontend can render list/detail screens without extra aggregation.
- Voting automatically promotes an incident from `REPORTED` to `CONFIRMED` once it reaches 5 votes.
- Incident lifecycle now tracks status history, assignment, resolution notes, and resolved timestamps.
- Non-GET API calls are protected by a lightweight in-memory rate limiter by default.
- Roles supported by the backend are `CITIZEN`, `MODERATOR`, `OFFICIAL`, and `ADMIN`.
- `POST /api/ai/detect` requires JWT, accepts `multipart/form-data` field `image`, and forwards the image to the YOLO AI service.
- The YOLO service lives in `../ai-service`; it can run in mock mode until a trained `.pt` model is available.
- `POST /api/incidents` supports both JSON metadata and `multipart/form-data` with `images` files.
- Incident image uploads are stored under `MEDIA_UPLOAD_DIR` and served from `MEDIA_PUBLIC_BASE_PATH`.
- Notifications are persistent and can be polled by the frontend; realtime transport can be layered on later without changing the stored events.
