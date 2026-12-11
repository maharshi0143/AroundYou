# Deploy Around You (Vercel frontend + Render backend)

This project is a split deploy:
- **Frontend**: `frontend/` (Vite + React) -> **Vercel**
- **Backend**: `backend/` (Node/Express + Socket.IO) -> **Render**
- **Database**: Postgres (Neon recommended)

> I also applied a small required backend fix for this setup: refresh cookies now use `SameSite=None; Secure` in production (so login/session refresh works across Vercel -> Render), and CORS origin parsing supports a comma-separated list.

---

## 1) What I created/changed for deployment

Created:
- `frontend/vercel.json` - SPA rewrite so `/login`, `/activities/...` refresh works on Vercel.
- `frontend/.env.example` - frontend env template.
- `backend/.env.example` - backend env template.
- `backend/render.yaml` - optional Render blueprint.
- `DEPLOYMENT.md` - this guide.

Changed (minimal, required for cross-domain deploy):
- `backend/src/utils/cookies.js` - production cookie uses `SameSite=None; Secure` (cross-domain Vercel+Render).
- `backend/src/config/environment.js` - supports comma-separated `CORS_ORIGIN` values and trims trailing slashes.

---

## 2) Before you deploy (get these ready)

1. **GitHub repo** with this project pushed.
2. **Production Postgres DB** (Neon). Copy its connection string (`DATABASE_URL`).
   - Use a fresh/prod DB. (Your local/dev DB was cleaned earlier.)
3. **Render account** and **Vercel account**.
4. **Email provider** key (Resend or Brevo). `EMAIL_API_KEY` is required in production.
5. (Optional) **Cloudflare Turnstile** site key + secret key.
6. Generate a strong `JWT_ACCESS_SECRET` (32+ random chars).

---

## 3) Deploy BACKEND on Render first

Deploy backend first so you have the backend URL for Vercel.

### Option A (easy): Manual Web Service
1. Push code to GitHub.
2. Render dashboard -> **New +** -> **Web Service**.
3. Connect your GitHub repo.
4. Configure:
   - **Name**: `around-you-backend` (any)
   - **Root Directory**: `backend`
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Instance Type**: Free (or your choice)
5. Open **Environment** / **Environment Variables** and add the variables from the table below.
6. Click **Create Web Service** / Deploy.
7. After deploy, copy your backend URL, e.g. `https://around-you-backend.onrender.com`.

### Option B: Blueprint
1. Render -> **New +** -> **Blueprint**.
2. Select repo (it will detect `backend/render.yaml`).
3. Fill the `sync: false` env vars in Render.
4. Deploy.

### Render (Backend) environment variables — paste these

| Variable | Required | Value to paste | Notes |
|---|---:|---|---|
| `NODE_ENV` | Yes | `production` | Must be `production`. |
| `PORT` | No (Render sets it) | `4000` optional | App reads `PORT`; Render injects one automatically. |
| `TRUST_PROXY` | Yes | `true` | Required behind Render proxy (rate-limit/client IP correctness). |
| `DATABASE_URL` | Yes | `postgresql://USER:PASSWORD@HOST/DB?sslmode=require` | Your production Postgres (Neon) connection string. |
| `CORS_ORIGIN` | Yes | `https://YOUR-VERCEL-APP.vercel.app` | **Exact frontend origin**, no trailing slash. For multiple, comma-separate: `https://app.vercel.app,https://preview.vercel.app` |
| `APP_URL` | Yes | `https://YOUR-VERCEL-APP.vercel.app` | Frontend URL used in verification/reset email links. |
| `JWT_ACCESS_SECRET` | Yes | *(long random secret)* | 32+ chars. Keep private. (Blueprint can auto-generate.) |
| `BCRYPT_ROUNDS` | Recommended | `12` | Safe default. |
| `EMAIL_PROVIDER` | Yes | `resend` or `brevo` | Must be one of these. |
| `EMAIL_API_KEY` | Yes (prod) | *(your email provider API key)* | Required in production or backend will fail to start. |
| `EMAIL_FROM` | Yes | `Around You <no-reply@yourdomain.com>` | Must be a sender verified/allowed by your provider. |
| `TURNSTILE_ENABLED` | Optional | `false` (or `true`) | Set `true` only when secret key is set. |
| `TURNSTILE_SECRET_KEY` | If Turnstile enabled | *(Turnstile secret key)* | Required when `TURNSTILE_ENABLED=true`. |
| `TURNSTILE_VERIFY_URL` | Optional | `https://challenges.cloudflare.com/turnstile/v0/siteverify` | Default. |
| `SENTRY_DSN` | Optional | *(Sentry DSN)* | Optional error monitoring. |

### Run database migrations (important)
After `DATABASE_URL` is set (Render shell, or locally pointed at prod DB):

```bash
cd backend
npm install
npm run migrate
```

If running locally against prod DB, temporarily set `DATABASE_URL` to the prod DB for that command only.

### Verify backend is up
Open in browser:
- `https://YOUR-RENDER-BACKEND.onrender.com/api/v1/health`

Expected: JSON like `{"status":"ok","db":"up" ...}`.

---

## 4) Deploy FRONTEND on Vercel

1. Vercel dashboard -> **Add New...** -> **Project**.
2. Import the same GitHub repo.
3. Set project settings:
   - **Framework Preset**: Vite (Vercel usually auto-detects)
   - **Root Directory**: `frontend`  (**important**)
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
   - **Install Command**: `npm install` (default)
4. Add Environment Variables from the table below.
5. Click **Deploy**.
6. Copy your frontend URL, e.g. `https://around-you.vercel.app`.

### Vercel (Frontend) environment variables — paste these

| Variable | Required | Value to paste | Notes |
|---|---:|---|---|
| `VITE_API_URL` | Yes | `https://YOUR-RENDER-BACKEND.onrender.com/api/v1` | **Must include `/api/v1`**. |
| `VITE_SOCKET_URL` | Yes | `https://YOUR-RENDER-BACKEND.onrender.com` | Same backend origin, **no `/api/v1`**. |
| `VITE_TURNSTILE_SITE_KEY` | Only if Turnstile enabled | *(Cloudflare Turnstile site key)* | Public key. Leave empty if Turnstile is off. |
| `VITE_APP_NAME` | Optional | `Around You` | Optional. |

> Vite env vars are baked into the build. If you change them later, **redeploy** the frontend.

---

## 5) Final wiring after both are live (do this)

1. Take the real Vercel URL (for example `https://around-you.vercel.app`).
2. Go to Render -> your backend service -> **Environment**.
3. Set/update:
   - `CORS_ORIGIN=https://around-you.vercel.app` (exact, no trailing slash)
   - `APP_URL=https://around-you.vercel.app`
4. Save changes and let Render redeploy/restart.
5. Make sure Vercel envs point to the real Render URL:
   - `VITE_API_URL=https://around-you-backend.onrender.com/api/v1`
   - `VITE_SOCKET_URL=https://around-you-backend.onrender.com`
6. If you changed Vercel envs, redeploy frontend.

---

## 6) How to test (after deploy)

Test with **two separate browser profiles** (normal + incognito / two Chrome profiles). Do not use two tabs in the same profile for two different accounts (refresh cookie is shared per site).

Smoke test:
- [ ] Open frontend URL -> landing loads
- [ ] Register new account -> verification email arrives -> link works
- [ ] Login works and stays logged in after refresh
- [ ] Host creates activity (pin location search + map pin)
- [ ] Second user (other browser profile) joins activity
- [ ] Host approves (if host-approval mode)
- [ ] Approved participant sees exact location + **Get directions**
- [ ] Chat sends/receives messages
- [ ] Host can delete their activity

---

## 7) Common issues / fixes

- **CORS error in browser console**: `CORS_ORIGIN` does not exactly match frontend origin. Fix it (no trailing slash), redeploy backend.
- **Login succeeds but session drops / 401 after refresh**: check backend is deployed with the updated cookie code (`SameSite=None; Secure` in production) and `TRUST_PROXY=true`. Also confirm frontend uses `https` backend URL.
- **Socket/chat not connecting**: check `VITE_SOCKET_URL` points to backend origin (no `/api/v1`) and CORS_ORIGIN is correct.
- **Email verification/reset link points to localhost**: set `APP_URL` to real Vercel URL and redeploy backend.
- **Emails not sending**: set `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` correctly. In production API key is required.
- **Turnstile error on forgot/register**: either set both Turnstile keys (backend secret + frontend site key) and `TURNSTILE_ENABLED=true`, or keep Turnstile off on both sides.
- **404 on page refresh (Vercel)**: ensure `frontend/vercel.json` is deployed.
- **DB errors**: confirm `DATABASE_URL` is correct and migrations were run.
- **Render free service sleeps**: first request may be slow/cold start.

---

## 8) Security notes

- Never commit real `.env` secrets.
- Rotate any secrets that were shared in chat/logs.
- Use strong `JWT_ACCESS_SECRET`.
- Use separate browser profiles for multi-account testing.
