# CityPulse Frontend

Next.js frontend for the CityPulse civic incident platform.

## Run

```bash
npm install
npm run dev
```

The app expects the Java backend to run separately. The main user flows are wired to the Spring Boot API.

Use `NEXT_PUBLIC_API_BASE_URL` to point the frontend at the Spring Boot API when needed.
Use `NEXT_PUBLIC_GOOGLE_MAPS_TILE_API_KEY` to enable the photorealistic 3D city map powered by Google Map Tiles API.
For social login setup, see [`../SOCIAL_LOGIN_SETUP.md`](../SOCIAL_LOGIN_SETUP.md).

## Main Routes

- `/`: guest landing page, or authenticated city map after login
- `/report`: incident submission flow with image upload, AI detection, and location auto-fill
- `/my-reports`: citizen report tracking
- `/incidents/[id]`: incident detail
- `/dashboard`: operations analytics
- `/admin`: moderation and operations queue

## Current Direction

- Backend for the project remains Spring Boot / Java
- YOLO detection is routed through the Java API into `../ai-service`
- Notifications are available through the shared shell alert center
