# Around You - Backend

Backend API for Around You, a location-based activity platform.

## Requirements

- Node.js 20 or newer
- A PostgreSQL database (Neon)

## Setup

1. Install dependencies:

```bash
npm install
```

2. Copy `.env.example` to `.env` and fill in the values:

```bash
cp .env.example .env
```

3. Run database migrations:

```bash
npm run migrate
```

4. Start the API:

```bash
npm run dev
```

The API runs on `http://localhost:4000` and exposes `/api/v1/health`.

## Testing

Tests run against a **separate** database (`TEST_DATABASE_URL`), never the
development database. The test database name must end with `_test` because the
reset script drops and recreates it before each run.

```bash
# required: a separate test database on a direct (non-pooler) endpoint
TEST_DATABASE_URL=postgresql://user:password@host/aroundyou_test?sslmode=verify-full

npm run verify        # syntax + lint + full test suite
npm run test:coverage # with coverage report
```

Each test file runs in its own process. The pre-test step resets the test DB and
migrations are applied automatically under an advisory lock. No real emails are
sent during tests.

## API so far

All responses use `{ "success": true, "data": ... }` on success and
`{ "success": false, "error": { "code", "message" } }` on failure.

| Method | Path | Description |
|---|---|---|
| POST | `/api/v1/auth/register` | Create an account (18+ only) and send a verification email |
| POST | `/api/v1/auth/verify-email` | Verify an email with the token from the email |
| POST | `/api/v1/auth/resend-verification` | Send a new verification email (logged in) |
| POST | `/api/v1/auth/login` | Log in and receive an access token |
| POST | `/api/v1/auth/refresh` | Rotate the refresh cookie and get a new access token |
| POST | `/api/v1/auth/logout` | Log out of the current session |
| POST | `/api/v1/auth/logout-all` | Log out of every device (logged in) |
| POST | `/api/v1/auth/forgot-password` | Send a password reset email |
| POST | `/api/v1/auth/reset-password` | Set a new password with the reset token |
| POST | `/api/v1/auth/change-password` | Change your password and sign out other sessions (logged in) |
| POST | `/api/v1/auth/change-email` | Change your email and re-verify the new address (logged in) |
| DELETE | `/api/v1/auth/account` | Delete your own account (logged in) |
| GET | `/api/v1/users/me` | Read your account and profile (logged in) |
| PATCH | `/api/v1/users/me` | Update your profile and interests (logged in) |
| GET | `/api/v1/users/:id` | Read another user's public profile |
| GET | `/api/v1/categories` | List activity categories |
| GET | `/api/v1/activities` | Discover published, upcoming activities |
| GET | `/api/v1/activities/mine` | List your own activities (logged in) |
| GET | `/api/v1/activities/:id` | Read one activity (public details only) |
| POST | `/api/v1/activities` | Create an activity (logged in, verified email) |
| PATCH | `/api/v1/activities/:id` | Update your activity before it starts |
| POST | `/api/v1/activities/:id/cancel` | Cancel your activity |
| POST | `/api/v1/activities/:id/complete` | Mark your activity as completed |
| GET | `/api/v1/activities/:id/location` | Exact address and directions (host or approved participants) |
| POST | `/api/v1/activities/:id/join` | Join an activity (logged in, verified email) |
| POST | `/api/v1/activities/:id/leave` | Leave an activity you joined |
| GET | `/api/v1/activities/:id/participants` | Approved member list (host or approved members) |
| GET | `/api/v1/activities/:id/requests` | Pending join requests (host only) |
| POST | `/api/v1/activities/:id/requests/:userId/approve` | Approve a join request (host only) |
| POST | `/api/v1/activities/:id/requests/:userId/reject` | Reject a join request (host only) |
| DELETE | `/api/v1/activities/:id/participants/:userId` | Remove an approved member (host only) |
| GET | `/api/v1/activities/:id/messages` | Read activity chat history (host or approved members) |
| DELETE | `/api/v1/activities/:id/messages/:messageId` | Soft-delete a chat message (sender or host) |
| POST | `/api/v1/reports` | Report a user, activity, or message (logged in) |
| GET | `/api/v1/admin/reports` | List reports (admin only) |
| PATCH | `/api/v1/admin/reports/:id` | Update report status (admin only) |
| PATCH | `/api/v1/admin/users/:id/status` | Suspend or restore a user (admin only) |
| POST | `/api/v1/admin/activities/:id/take-down` | Cancel a reported activity (admin only) |
| POST | `/api/v1/admin/messages/:id/take-down` | Hide a reported message (admin only) |
| POST | `/api/v1/users/:id/block` | Block a user (logged in) |
| DELETE | `/api/v1/users/:id/block` | Unblock a user (logged in) |

Access tokens are sent as `Authorization: Bearer <token>`. The refresh token
lives in an HttpOnly cookie and is rotated on every refresh.

### Discovery filters

`GET /api/v1/activities` accepts `city`, `category_id`, `date` (`YYYY-MM-DD`),
`search`, `available_only` (`true`/`false`), `limit` (1-50, default 20) and
`cursor`. Pass the `next_cursor` value from one response into the next request
to get the following page.

Public activity responses show the city and a rounded area only. The exact
place, address, coordinates and directions are returned by the location
endpoint to the host and approved participants.

### Joining an activity

- `instant` activities approve a join request immediately.
- `host_approval` activities keep the request `pending` until the host
  approves or rejects it. A pending request does not hold a seat.
- Seats are checked inside a locked transaction, so two people cannot take
  the last seat at the same time.
- People can leave and join again while seats remain. Hosts cannot join or
  leave their own activity.

### Activity chat

- Chat is available over Socket.IO after connecting with a JWT access token in
  `handshake.auth.token`.
- Only the host and approved participants can join an activity room.
- Clients send `chat:join`, `chat:leave`, `message:send`, and `message:delete`;
  the server emits `message:new`, `message:deleted`, `chat:closed`, and
  `chat:evicted`.
- Messages are stored before broadcast, limited to 1000 characters, and chat
  history is returned newest-first with cursor pagination.
- Cancelled or completed activities become read-only. Leaving/removal/reject
  evicts the person from the room immediately.
- Redis Socket.IO adapter is deferred for later (needed only when we run more
  than one backend server).

### Safety and moderation

- Reports accept exactly one target (`reported_user_id`, `activity_id`, or
  `message_id`) with a fixed category. Duplicate reports for the same target by
  the same reporter within 24 hours are rejected.
- Reporter identity is not exposed by report responses.
- Admin access is role-based (`user_roles.role = 'admin'`). Admins can list
  reports and update report status; status changes are written to `audit_logs`.
- Blocking prevents joining the other person's activities and blocks chat
  access between blocked users (checked on every chat action).

## Hardening (M7)

- `helmet()` security headers are enabled, JSON body size is limited, and CORS
  is restricted to `CORS_ORIGIN`.
- Set `TRUST_PROXY=true` when running behind Cloudflare or another proxy so
  rate limiting uses the real client IP.
- Rate limiting is active on auth, reports, and activity creation (disabled in
  tests).
- Cloudflare Turnstile checks are wired on the server for register,
  forgot-password, and activity create. They are off by default. To enable:
  set `TURNSTILE_ENABLED=true` and provide `TURNSTILE_SECRET_KEY` (frontend must
  send `turnstile_token`).
- Sentry is wired for production error monitoring. It starts only when `NODE_ENV=production` and `SENTRY_DSN` is set (see `src/instrument.js`, imported first by `src/server.js`).
- Real email delivery is still off until you provide email API credentials
  (`EMAIL_PROVIDER`, `EMAIL_API_KEY`, verified `EMAIL_FROM`). Without a key,
  dev mode prints emails to the console.

## Admin / maintenance helpers

- Grant admin role: `npm run admin:make -- user@example.com`
- Clean expired/revoked tokens: `npm run tokens:cleanup`

## Email in development

Without `EMAIL_API_KEY`, verification and reset emails are printed to the
console instead of being sent. Set `EMAIL_API_KEY` and `EMAIL_FROM` to send
real email through Resend (default) or Brevo (`EMAIL_PROVIDER=brevo`).

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the API with auto-reload |
| `npm start` | Start the API |
| `npm test` | Run the test suite (resets `TEST_DATABASE_URL`) |
| `npm run test:coverage` | Run tests with coverage (resets `TEST_DATABASE_URL`) |
| `npm run test:db:reset` | Drop and recreate the test database (name must end with `_test`) |
| `npm run check` | Syntax-check `src/` and `tests/` |
| `npm run lint` | Run ESLint |
| `npm run verify` | Run syntax check + lint + tests |
| `npm run migrate` | Apply pending SQL migrations |
| `npm run migrate:status` | Show applied and pending migrations |

## Folder layout

```text
src/
  config/         Environment and database setup
  controllers/    HTTP request handlers
  middlewares/    Express middlewares
  migrations/     SQL migrations and the runner
  repositories/   Database queries
  routes/         API route definitions
  services/       Business logic
  utils/          Small shared helpers
  app.js          Express app
  server.js       Server entry point
tests/            Automated tests
```
