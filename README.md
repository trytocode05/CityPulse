# CityPulse

<p align="center">
  <img src="citypulse-app/public/hanoi-logo-badge.png" alt="CityPulse logo" width="220" />
</p>

<p align="center">
  <strong>A civic incident reporting platform for faster city response.</strong>
</p>

<p align="center">
  CityPulse helps residents report urban issues, helps operations teams triage and resolve them, and gives administrators a clearer view of what is happening across the city.
</p>

## Why CityPulse

CityPulse is built for practical civic workflows:

- Citizens can report issues such as potholes, flooding, garbage, broken infrastructure, traffic problems, and pollution.
- Operations teams can review reports, assign handlers, update progress, and confirm resolution.
- Administrators can monitor trends, backlog, district hotspots, and response activity.
- An optional AI service can suggest incident category and severity from uploaded images.

## Product Snapshot

| Area | What it does |
| --- | --- |
| Web app | Guest landing page, authenticated city map, incident reporting, dashboard, admin queue, notifications |
| Mobile app | Field reporting with camera, gallery, location, AI detection, and "My Reports" tracking |
| Backend API | JWT auth, RBAC, incidents, votes, comments, notifications, media upload, assignment, status history |
| AI service | YOLO-based or mock image analysis for incident classification |
| Database | PostgreSQL + PostGIS for core data and geospatial queries |

## Visual Overview

### System architecture

```mermaid
flowchart LR
    Citizen[Citizen / Resident]
    Ops[Moderator / Official / Admin]
    Web[Next.js Web App]
    Mobile[Expo Mobile App]
    API[Spring Boot API]
    DB[(PostgreSQL + PostGIS)]
    Media[Local Media Storage]
    AI[FastAPI AI Service]

    Citizen --> Web
    Citizen --> Mobile
    Ops --> Web
    Web --> API
    Mobile --> API
    API --> DB
    API --> Media
    API --> AI
```

### Incident lifecycle

```mermaid
flowchart LR
    Reported[REPORTED]
    Confirmed[CONFIRMED]
    Progress[IN_PROGRESS]
    Resolved[RESOLVED]
    Rejected[REJECTED]

    Reported --> Confirmed
    Confirmed --> Progress
    Progress --> Resolved
    Reported --> Rejected
    Confirmed --> Rejected
```

### Main user journey

```mermaid
sequenceDiagram
    participant Citizen
    participant Client as Web/Mobile Client
    participant API as Spring Boot API
    participant AI as AI Service
    participant Ops as Operations Team

    Citizen->>Client: Submit report with location and images
    Client->>API: Create incident
    API->>AI: Optional image detection
    AI-->>API: Suggested category and severity
    API-->>Client: Incident created
    Ops->>API: Review, assign, update status
    API-->>Citizen: Notifications and status changes
```

## Repository Structure

```text
CityPulse/
|- backend/          Spring Boot API
|- citypulse-app/    Next.js web app
|- citypulse-mobile/ Expo mobile app
|- ai-service/       FastAPI AI detection service
|- docs/             project documentation
|- tools/            local tooling, including portable Maven
```

## Core Features

- JWT authentication with role-based access control
- Public incident browsing and authenticated reporting
- Incident image upload with optional AI-assisted classification
- Community voting with automatic confirmation threshold
- Comments, reactions, and incident history
- Assignment and operations workflow
- Status tracking from report to resolution
- Notifications for major incident events
- District-level dashboard analytics
- Mobile-first reporting flow for field use

## Roles

The backend currently supports four roles:

- `CITIZEN`
- `MODERATOR`
- `OFFICIAL`
- `ADMIN`

Operational notes:

- Citizens create and follow their own reports.
- Moderators and officials can work the operational queue.
- Officials and admins can be assigned incidents.
- Only the assigned handler or an admin can mark an incident as `RESOLVED`.

## Tech Stack

### Backend

- Java 21
- Spring Boot 3
- Spring Security + JWT
- Spring Data JPA
- PostgreSQL + PostGIS
- Flyway

### Web

- Next.js 16
- React 19
- TypeScript
- Tailwind CSS 4

### Mobile

- Expo 53
- React Native 0.79

### AI

- FastAPI
- Optional YOLO model runtime

## Quick Start

### 1. One-command local startup

From the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\dev-start.ps1
```

To launch the mobile Expo server too:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\dev-start.ps1 -WithMobile
```

To inspect running services:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\dev-status.ps1
```

This script starts:

- PostgreSQL on `5432`
- backend API on `8080`
- web app on `3000`
- AI service on `8090`
- Expo dev server on `8081` when `-WithMobile` is enabled

### 2. Open the app

- Web app: `http://localhost:3000`
- Backend health: `http://localhost:8080/actuator/health`
- AI health: `http://localhost:8090/health`

### 3. Use the seeded admin account

- Email: `admin@citypulse.local`
- Password: `Admin12345!`

## Manual Setup

### Prerequisites

- Java 21
- Node.js
- Docker Desktop
- Python 3.11+ for local AI service work

### Database and AI service

```powershell
cd D:\CityPulse\backend
docker compose up -d postgres ai-service
```

By default, the AI container runs in lightweight mock mode for faster local startup.

If you want a real YOLO-enabled container build:

```powershell
$env:INSTALL_YOLO="true"
docker compose up -d --build ai-service
```

### Backend

```powershell
cd D:\CityPulse\backend
$env:ADMIN_EMAIL="admin@citypulse.local"
$env:ADMIN_PASSWORD="Admin12345!"
$env:ADMIN_FULL_NAME="CityPulse Admin"
$env:AI_DETECTION_SERVICE_URL="http://localhost:8090"
D:\CityPulse\tools\apache-maven-3.9.9\bin\mvn.cmd spring-boot:run
```

### Web app

```powershell
cd D:\CityPulse\citypulse-app
npm install
npm run dev
```

Useful environment variables:

- `NEXT_PUBLIC_API_BASE_URL`
- `NEXT_PUBLIC_GOOGLE_MAPS_TILE_API_KEY`

### Mobile app

```powershell
cd D:\CityPulse\citypulse-mobile
npm install
npm run start
```

Useful environment variable:

```powershell
$env:EXPO_PUBLIC_API_BASE_URL="http://192.168.0.100:8080"
```

### AI service

```powershell
cd D:\CityPulse\ai-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8090
```

To run with a real model instead of mock mode:

```powershell
pip install -r requirements-yolo.txt
$env:AI_MOCK_MODE="false"
$env:YOLO_MODEL_PATH="D:\CityPulse\models\citypulse-yolo.pt"
```

## Service Responsibilities

### `backend/`

The Spring Boot API is the source of truth for:

- authentication
- authorization
- incident lifecycle
- comments and votes
- notifications
- media upload
- dashboard analytics
- AI bridge requests

More details: [backend/README.md](backend/README.md)

### `citypulse-app/`

The Next.js app provides:

- guest landing experience
- authenticated city map
- report submission flow
- incident detail and engagement
- analytics dashboard
- operations/admin workspace

More details: [citypulse-app/README.md](citypulse-app/README.md)

### `citypulse-mobile/`

The Expo mobile app focuses on:

- camera-first reporting
- location capture
- AI detection handoff
- mobile-friendly "My Reports" flow

More details: [citypulse-mobile/README.md](citypulse-mobile/README.md)

### `ai-service/`

The FastAPI service provides:

- mock detection for fast demos
- optional YOLO-backed detection for real model inference

More details: [ai-service/README.md](ai-service/README.md)

## Key API Capabilities

Representative backend capabilities include:

- auth: register, login, current user session
- incidents: list, detail, create, history, nearby search, heatmap, status update
- engagement: comments and community voting
- operations: assignment and admin role management
- notifications: inbox, unread summary, mark read
- dashboard: stats, trends, district breakdown
- AI: image detection through the backend bridge

For the endpoint list, see [backend/README.md](backend/README.md).

## Verification

### Backend tests

```powershell
cd D:\CityPulse\backend
D:\CityPulse\tools\apache-maven-3.9.9\bin\mvn.cmd test
```

### Web lint

```powershell
cd D:\CityPulse\citypulse-app
npm run lint
```

### AI service syntax check

```powershell
cd D:\CityPulse
python -c "import ast, pathlib; [ast.parse(path.read_text(encoding='utf-8')) for path in pathlib.Path(r'D:\CityPulse\ai-service\app').glob('*.py')]; print('python syntax ok')"
```

## Documentation

- [docs/README.md](docs/README.md)
- [CONTRIBUTING.md](CONTRIBUTING.md)
- [AGENTS.md](AGENTS.md)

## Current Limits

This repository is strong for local development and product iteration, but still has clear production-hardening work ahead:

- move media from local disk to object storage
- add richer integration and end-to-end test coverage
- train and evaluate a production YOLO model
- expand bulk operations and workflow controls
- harden deployment, monitoring, and operational automation

## Recommended README Visual Additions Later

This repository already benefits from the Mermaid diagrams above. If you want the README to become even more persuasive on GitHub, the next best images to add are:

1. A screenshot of the web map with live incident markers
2. A screenshot of the admin operations queue
3. A screenshot of the mobile reporting flow
4. A short GIF showing report creation to resolution

Those assets are not currently curated in the repo, so the README uses diagrams instead of placeholder screenshots.
