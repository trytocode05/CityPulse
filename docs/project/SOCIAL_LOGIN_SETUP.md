# CityPulse Social Login Setup

This project already contains the frontend and backend code paths for Google and Facebook login.
To make them work in a real environment, you must provide app credentials from Google and Meta.

## 1. Frontend env

Create `citypulse-app/.env.local` from `citypulse-app/.env.local.example` and set:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:8080
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
NEXT_PUBLIC_FACEBOOK_APP_ID=your-facebook-app-id
```

After changing these values, restart the Next.js dev server.

## 2. Google setup

Open the Google Identity setup guide:

- https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid

Configure at least:

- OAuth 2.0 Web client
- Authorized JavaScript origins:
  - `http://localhost`
  - `http://localhost:3000`

For the current CityPulse flow, the default scopes `openid`, `email`, and `profile` are enough.

## 3. Facebook setup

Open the Meta Facebook Login for Web guide:

- https://developers.facebook.com/docs/facebook-login/web

Configure at least:

- A Facebook App with Facebook Login enabled
- Login with JavaScript SDK: enabled
- Allowed Domains for JavaScript SDK:
  - your real site domain
  - a secure local tunnel domain if you use one
- Valid OAuth Redirect URIs:
  - your site callback URL if you later switch to redirect flow

Important:

- Meta documents that authentication actions with the JavaScript SDK are supported on HTTPS pages.
- For local development, Facebook login is more reliable through an HTTPS tunnel such as `https://<subdomain>.ngrok-free.app` forwarded to `http://localhost:3000`.

## 4. Backend behavior

Backend endpoint already exists:

- `POST /api/auth/social`

It exchanges the provider access token for CityPulse JWT session data.

## 5. Current limitations

Without real provider credentials, the app cannot complete Google or Facebook login.
The UI can render, but OAuth cannot succeed until the provider dashboards are configured.
