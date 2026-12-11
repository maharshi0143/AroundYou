<p align="center">
  <img src="./Logo.png" alt="Around You logo" width="120" />
</p>

# Around You

Around You is a local activities platform where people can discover nearby activities, host plans, join others, and coordinate safely. Hosts can pin an exact meetup location on a map, and approved participants can view the location and get directions.

## Features

- **Discover activities** — browse local activities by city/category/filters.
- **Host activities** — create an activity with schedule, capacity, joining method (instant / host approval), and a pinned map location.
- **Map pin + search** — pick a meetup spot using OpenStreetMap (Leaflet) with place search.
- **Join flow** — request/join activities; hosts can review participants/requests.
- **Exact location access** — exact meetup location is visible to the host and approved/joined participants, with **Get directions** (Google Maps) and **Open in map**.
- **Realtime chat** — activity group chat via Socket.IO.
- **Auth & profiles** — register/login, email verification, password reset, profile/settings.
- **Safety/ops** — reporting/blocking flows, admin/moderation backend routes, health endpoint.

## Tech Stack

**Frontend (`frontend/`)**
- React 18 + Vite (JavaScript)
- Tailwind CSS v4
- React Router, TanStack Query, Zustand
- React Hook Form + Zod
- Axios, Socket.IO client
- Leaflet / react-leaflet (OpenStreetMap, no API key)
- Phosphor Icons, Framer Motion

**Backend (`backend/`)**
- Node.js + Express (ES modules)
- PostgreSQL (`pg`)
- JWT auth (access token + refresh cookie)
- Socket.IO
- Zod validation, Helmet, rate limiting
- Email (Resend/Brevo), optional Cloudflare Turnstile, optional Sentry

## Project Structure

```text
.
├── Logo.png
├── README.md
├── DEPLOYMENT.md              # Vercel + Render deploy guide
├── backend/                   # Express API + Socket.IO + migrations
│   ├── src/
│   ├── .env.example
│   └── render.yaml
└── frontend/                  # Vite React app
    ├── public/
    ├── src/
    ├── .env.example
    └── vercel.json
```

## Local Development

### Prerequisites
- Node.js 20+
- PostgreSQL database (dev DB)
- (Optional) separate test DB for backend tests

### 1) Backend setup

```bash
cd backend
npm install
cp .env.example .env
```

Fill `backend/.env` (see `backend/.env.example`), then run migrations and start the API:

```bash
npm run migrate
npm run dev
```

Backend default: `http://localhost:4000` (API base: `http://localhost:4000/api/v1`).

### 2) Frontend setup

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Frontend default: `http://localhost:5173`.

For local dev, the frontend can use the Vite proxy defaults (`VITE_API_URL=/api/v1`, empty `VITE_SOCKET_URL`). For a deployed backend, set the full backend URLs in `frontend/.env` (see `frontend/.env.example`).

## Environment Variables

- Frontend: `frontend/.env.example`
- Backend: `backend/.env.example`

Key backend vars: `DATABASE_URL`, `JWT_ACCESS_SECRET`, `CORS_ORIGIN`, `APP_URL`, `EMAIL_*`, optional `TURNSTILE_*`.
Key frontend vars: `VITE_API_URL`, `VITE_SOCKET_URL`, optional `VITE_TURNSTILE_SITE_KEY`.

> Never commit real `.env` secrets.

## Scripts

**Backend (`backend/`)**
- `npm run dev` — start API with watch mode
- `npm start` — start API
- `npm run migrate` — run DB migrations
- `npm run check` — syntax check
- `npm test` — run tests (uses `TEST_DATABASE_URL`)

**Frontend (`frontend/`)**
- `npm run dev` — start Vite dev server
- `npm run build` — production build
- `npm run preview` — preview production build
- `npm run lint` — lint

## Deployment (Vercel + Render)

See **[DEPLOYMENT.md](./DEPLOYMENT.md)** for the full step-by-step guide, including:
- Render backend env vars / start command
- Vercel frontend env vars / root directory
- DB migration step
- SPA rewrite (`frontend/vercel.json`)
- Cross-domain auth cookie notes

## Testing Notes

- For multi-account manual testing (host + participant), use **separate browser profiles** (e.g. normal + incognito). The same browser profile shares the refresh cookie, which can cause session collisions.
- Health check: `GET /api/v1/health`

## License

No license file is included in this repository yet.
