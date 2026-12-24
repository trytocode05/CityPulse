# CityPulse Java Backend

Spring Boot backend for CityPulse civic incident reporting.

## Stack

- Java 21
- Spring Boot 3.3.5
- Spring Security + JWT
- Spring Data JPA
- PostgreSQL + PostGIS
- Flyway migrations (`V1` through `V7`)

## Run

Install Maven, start PostgreSQL + PostGIS with a `citypulse` database (via `docker compose up -d`), then run:

```bash
cd backend
mvn spring-boot:run
```

Default local-first environment (zero cloud keys required):

```bash
DATABASE_URL=jdbc:postgresql://127.0.0.1:5432/citypulse
DATABASE_USERNAME=citypulse
DATABASE_PASSWORD=citypulse
JWT_SECRET=change-this-development-secret-change-this-development-secret
CORS_ALLOWED_ORIGINS=http://localhost:3000
RATE_LIMIT_ENABLED=true
RATE_LIMIT_REQUESTS_PER_WINDOW=60
RATE_LIMIT_WINDOW_SECONDS=60
AI_DETECTION_ENABLED=true
AI_DETECTION_SERVICE_URL=http://localhost:8090
AI_DETECTION_FALLBACK_TO_MOCK=true
AI_DETECTION_TIMEOUT=20s
MEDIA_STORAGE_PROVIDER=local
MEDIA_UPLOAD_DIR=uploads
MEDIA_PUBLIC_BASE_PATH=/uploads
MAIL_ENABLED=false
EXPO_PUSH_ENABLED=false
AUTH_EXPOSE_DEV_RESET_TOKEN=true
```

## API

```txt
POST  /api/auth/register
POST  /api/auth/login
POST  /api/auth/social
GET   /api/auth/me
PUT   /api/auth/profile
POST  /api/auth/profile/avatar
POST  /api/auth/change-password
POST  /api/auth/forgot-password
POST  /api/auth/reset-password

GET   /api/incidents?status=&district=&category=&severity=&q=&minVotes=&minComments=&minAiConfidence=&from=&to=&assignedToId=
GET   /api/incidents/mine
GET   /api/incidents/nearby?latitude=&longitude=&radiusMeters=
GET   /api/incidents/duplicates?latitude=&longitude=&category=&radiusMeters=150
GET   /api/incidents/heatmap?gridSize=
POST  /api/incidents
GET   /api/incidents/{id}
PUT   /api/incidents/{id}
DELETE /api/incidents/{id}
GET   /api/incidents/{id}/history
PATCH /api/incidents/{id}/status
POST  /api/incidents/{id}/resolution-proof
POST  /api/incidents/{id}/verify-resolution

GET   /api/incidents/{id}/comments
POST  /api/incidents/{id}/comments
PATCH /api/incidents/{id}/comments/{commentId}/reactions
POST  /api/incidents/{id}/votes

GET   /api/dashboard/stats
GET   /api/dashboard/trends
GET   /api/dashboard/areas
GET   /api/dashboard/categories
GET   /api/dashboard/sla

POST  /api/ai/detect

GET   /api/notifications
GET   /api/notifications/summary
PATCH /api/notifications/{id}/read
PATCH /api/notifications/read-all
POST  /api/notifications/devices

GET   /api/gamification/me
GET   /api/gamification/leaderboard

GET   /api/realtime/incidents
GET   /api/events/stream

GET   /api/admin/users
GET   /api/admin/users/assignable
PATCH /api/admin/users/{id}/role
PATCH /api/admin/users/{id}/active
PATCH /api/admin/incidents/{id}/assign
PATCH /api/admin/incidents/bulk-status
PATCH /api/admin/incidents/bulk-assign
GET   /api/admin/priority-areas
GET   /api/admin/audit-logs
GET   /api/admin/incidents/export
GET   /api/admin/outbox
```
