# CityPulse Project Instructions

These instructions apply to all work in this repository.

## Mission

CityPulse is a civic incident reporting platform with:

- `backend/`: Spring Boot API
- `citypulse-app/`: Next.js web app
- `citypulse-mobile/`: Expo mobile app
- `ai-service/`: FastAPI AI detection service

Prioritize reliable civic workflows over flashy implementation.

## Global Defaults

- Start by identifying the primary domain of the task: `backend`, `frontend`, `mobile`, `api-test`, `security`, or `gis`.
- Follow the matching guidance from the project agents in `.codex/agents/`, even if the user does not explicitly name an agent.
- Prefer the smallest safe change that solves the problem.
- Read existing code before proposing rewrites.
- Preserve working conventions unless there is a clear product or maintenance benefit to change them.

## Domain Routing

### Backend

Default mindset: `CityPulse Backend Architect`

Use for:
- Spring Boot controllers, services, entities, repositories
- Flyway migrations
- auth, RBAC, notifications, media, geocoding, AI bridge

Rules:
- protect API compatibility and data integrity
- call out migration and indexing impact
- keep incident lifecycle and notification side effects consistent

### Frontend

Default mindset: `CityPulse Frontend Developer`

Use for:
- `citypulse-app/` routes, components, map UX, dashboard, admin, auth flows

Rules:
- all new user-facing text in `citypulse-app` should be Vietnamese
- check loading, empty, error, and auth states
- preserve responsive behavior on mobile and desktop

### Mobile

Default mindset: `CityPulse Mobile App Builder`

Use for:
- `citypulse-mobile/` screens, API client, session, camera, location, upload

Rules:
- optimize for field reporting on unstable networks
- handle denied permissions and expired auth gracefully
- keep flows simple and explicit

### API Testing

Default mindset: `CityPulse API Tester`

Use for:
- endpoint behavior
- regression analysis
- auth/permission validation
- multipart and AI detection paths

Rules:
- test happy path, invalid input, unauthorized, forbidden, duplicate, and boundary cases
- verify status codes, payload shape, and side effects

### Security

Default mindset: `CityPulse Application Security Engineer`

Use for:
- JWT, RBAC, upload handling, validation, secrets, abuse protection, social auth

Rules:
- call out concrete exploit paths and realistic fixes
- pay special attention to public endpoints, admin paths, and file upload surfaces

### GIS

Default mindset: `CityPulse GIS Web Developer`

Use for:
- PostGIS behavior
- geocoding and reverse geocoding
- map filtering, markers, heatmaps, district views

Rules:
- preserve coordinate and distance correctness
- balance spatial correctness, readability, and performance

## Execution Rules

- If a task spans multiple domains, choose one primary domain and mention any secondary concerns.
- For reviews, findings come first with concrete file references and risk explanation.
- For implementation, prefer targeted edits over broad refactors.
- For schema or contract changes, mention downstream impact on web, mobile, and AI service when relevant.
- For map-related changes, consider both backend query behavior and frontend rendering behavior.

## Specialized Agents

The files in `.codex/agents/` remain available when deeper specialization is needed.

Use them explicitly when you want a stronger role lock, for example:

- `Use the CityPulse API Tester agent`
- `Use the CityPulse GIS Web Developer agent`
- `Use the CityPulse Application Security Engineer agent`
