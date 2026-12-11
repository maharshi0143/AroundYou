# Around You Backend — API Documentation & Frontend Plan

> **Purpose:** Complete backend handoff for building the frontend.  
> **Source of truth:** `README.md`, `src/app.js`, `src/routes/*`, `src/controllers/*`, `src/services/*`, `src/validators/*`, `src/middlewares/*`, `src/realtime/socket.js`, `src/migrations/001_initial_schema.sql`, `src/config/environment.js`.  
> **Verification baseline (2026-12-08 local):** migrations applied (2/2), `npm run check` passed (76 files), `npm run lint` clean, `npm test` **120 passed / 0 failed / 0 skipped**, coverage **96.19% lines / 88.09% branches / 96.89% functions**. V1 Brevo real send accepted (messageId returned). V4 proxy rate-limit proven with `TRUST_PROXY=true`. Dev DB was not polluted by tests (separate `TEST_DATABASE_URL`).

---

## 1. What is built (backend feature status)

| Area | Feature | Status | Evidence / notes |
|---|---|---:|---|
| Health | DB-aware health check | ✅ Working | `GET /api/v1/health` → 200 `{status:"ok",database:"up"}` or 503 `database_unavailable`. |
| Auth | Register (18+) + verification email | ✅ Working | `POST /auth/register`; age check; duplicate email guarded; sends verification token/email. |
| Auth | Verify email | ✅ Working | `POST /auth/verify-email` with token. |
| Auth | Resend verification | ✅ Working | `POST /auth/resend-verification` (auth, rate-limited). |
| Auth | Login | ✅ Working | `POST /auth/login`; returns access token + sets HttpOnly refresh cookie. |
| Auth | Refresh token rotation | ✅ Working | `POST /auth/refresh`; rotates refresh cookie/session; revokes old token atomically. |
| Auth | Logout current session | ✅ Working | `POST /auth/logout`; revokes refresh session, clears cookie. |
| Auth | Logout all sessions | ✅ Working | `POST /auth/logout-all` (auth); revokes all sessions. |
| Auth | Forgot password | ✅ Working | `POST /auth/forgot-password`; generic response (no email enumeration). |
| Auth | Reset password | ✅ Working | `POST /auth/reset-password`; resets password, revokes sessions. |
| Auth | Change password | ✅ Working | `POST /auth/change-password` (auth); verifies current password; revokes sessions. |
| Auth | Change email | ✅ Working | `POST /auth/change-email` (auth); requires password; sets re-verification flow; revokes sessions. |
| Auth | Delete own account | ✅ Working | `DELETE /auth/account` (auth); soft-deletes (`account_status=deleted`), revokes sessions. |
| Users/Profile | Get my account + profile + interests | ✅ Working | `GET /users/me`. |
| Users/Profile | Update my profile/interests | ✅ Working | `PATCH /users/me`; partial update; interest IDs validated. |
| Users/Profile | Public profile | ✅ Working | `GET /users/:id`; no email/DOB; 404 for deleted/missing. |
| Categories | List categories | ✅ Working | `GET /categories` (seeded by migration). |
| Activities | Create activity | ✅ Working | `POST /activities` (auth + verified + rate limit + Turnstile when enabled). |
| Activities | Discover/list activities | ✅ Working | `GET /activities` with filters + cursor pagination; public-safe response. |
| Activities | My hosted activities | ✅ Working | `GET /activities/mine` (auth). |
| Activities | Activity detail | ✅ Working | `GET /activities/:id`; public for published; draft/cancelled restricted to host/related participant. |
| Activities | Update activity | ✅ Working | `PATCH /activities/:id` (host, before start, editable status). |
| Activities | Cancel activity | ✅ Working | `POST /activities/:id/cancel` (host); closes chat. |
| Activities | Complete activity | ✅ Working | `POST /activities/:id/complete` (host); closes chat. |
| Activities | Exact location (protected) | ✅ Working | `GET /activities/:id/location` (host or approved participant only). |
| Participation | Join activity | ✅ Working | `POST /activities/:id/join` (auth + verified). `instant` => approved; `host_approval` => pending. Seat-checked transaction. |
| Participation | Leave activity | ✅ Working | `POST /activities/:id/leave`. |
| Participation | List participants | ✅ Working | `GET /activities/:id/participants` (host or approved participant). |
| Participation | List pending requests | ✅ Working | `GET /activities/:id/requests` (host only). |
| Participation | Approve/reject request | ✅ Working | Host-only; approve is seat-checked; reject evicts from chat room. |
| Participation | Remove participant | ✅ Working | Host-only; evicts from chat room. |
| Chat | Real-time chat (Socket.IO) | ✅ Working | JWT handshake auth; join/leave/send/delete; membership checked per action. |
| Chat | Chat history (REST) | ✅ Working | `GET /activities/:id/messages` cursor pagination (newest-first page). |
| Chat | Delete message (REST) | ✅ Working | `DELETE /activities/:id/messages/:messageId` soft-delete; sender or host. |
| Chat | Read-only/eviction rules | ✅ Working | Closed/cancelled/completed => read-only; removed/rejected/left/blocked users evicted. |
| Safety | Report user/activity/message | ✅ Working | `POST /reports`; exactly one target; duplicate same target within 24h rejected. |
| Safety | Block / unblock user | ✅ Working | `POST/DELETE /users/:id/block`; blocked users cannot join/chat across block boundary. |
| Admin | Role-based admin access | ✅ Working | `requireAdmin` + `user_roles` (`role='admin'`). |
| Admin | List/update reports | ✅ Working | `GET/PATCH /admin/reports...` + audit log. |
| Admin | Suspend/restore user | ✅ Working | `PATCH /admin/users/:id/status`; suspend revokes sessions; audit log. |
| Admin | Take down activity/message | ✅ Working | Cancels activity / soft-deletes message; audit log. |
| Security | Validation | ✅ Working | Zod body/query/params validation; 400 `validation_error` with details. |
| Security | Auth guards | ✅ Working | Bearer JWT auth, optional auth, verified-email guard, admin guard. |
| Security | Rate limiting | ✅ Working | Auth/report/create-activity limiters; in-memory (single-instance). |
| Security | Turnstile (server-side) | ✅ Working (config-gated) | Enabled by env; fail-closed. Missing token 400; fail 400; verify unavailable 503. Live browser test deferred. |
| Security | Helmet/CORS/body limit/trust proxy | ✅ Working | JSON limit 100kb; CORS `credentials:true`; `TRUST_PROXY` supported. |
| Observability | Sentry wiring | ✅ Wired (live deferred) | Loads when `SENTRY_DSN` set; express error handler in prod+DSN. |
| Email | Brevo/Resend delivery | ✅ Working | Real Brevo send accepted (V1). No key => console in dev; tests never send real email. |
| DB | Migrations + test isolation | ✅ Working | Advisory-locked up migrations; dedicated `aroundyou_test` DB reset before tests. |

### Known notes / intentional constraints
- Access JWT is stateless until expiry; refresh-session revocation is the server-side control (logout/logout-all/change-password/email/delete/suspend revoke refresh sessions).
- Rate limiter is in-memory (OK for single instance; use shared store for multi-instance later).
- No endpoint for “my joined activities” list and no endpoint for “my blocked users list” (can be added later; not required by current frontend MVP if not planned).
- Chat message sending is Socket.IO-only (REST has history + delete).
- Live checks deferred: browser Turnstile (V2), Sentry event (V3), secret rotation before deploy (V5).

---

## 2. Global frontend integration contract

### Base / headers
- **Base URL:** `http://localhost:4000/api/v1` (dev). All app routes are under `/api/v1`.
- **JSON:** send `Content-Type: application/json`.
- **Auth:** `Authorization: Bearer <access_token>` for protected endpoints.
- **Cookies:** refresh token is an HttpOnly cookie. Frontend **must** use `credentials: "include"` (fetch) / `withCredentials: true` (axios) for auth flows.

### Response shapes
```json
// success
{ "success": true, "data": { /* endpoint-specific */ } }

// error
{ "success": false, "error": { "code": "validation_error", "message": "...", "details": [{ "field": "email", "message": "..." }] } }
```

### Common error codes
- `400` validation/invalid input (`validation_error`, `invalid_token`, `start_time_in_past`, etc.)
- `401` unauthenticated/expired session (`unauthorized`, `missing_session`, `invalid_session`, `invalid_credentials`)
- `403` forbidden/not verified/suspended (`forbidden`, `email_not_verified`, `account_suspended`, `not_activity_host`, `location_forbidden`, `chat_forbidden`)
- `404` not found (`not_found`, `request_not_found`, `message_not_found`)
- `409` conflict (`email_in_use`, `already_joined`, `activity_full`, `duplicate_report`)
- `429` rate limited (`rate_limited`)
- `503` dependency unavailable (`database_unavailable`, `turnstile_unavailable`)

### Auth/session handling (frontend rule)
1. On app start: call `POST /auth/refresh` with credentials. If success, store access token + user in memory.
2. For protected API calls: attach bearer access token.
3. On 401 from API: attempt one refresh; retry original request once; if refresh fails, clear session and route to login.
4. On logout/change-password/change-email/delete-account: clear local auth state (server revokes sessions / clears cookie).

---

## 3. API reference

## 3.1 Health
| Method | Path | Auth | Request | Response data |
|---|---|---|---|---|
| GET | `/health` | No | — | `{ "status": "ok", "database": "up" }` |

## 3.2 Auth
| Method | Path | Auth | Request body | Response data |
|---|---|---|---|---|
| POST | `/auth/register` | No + rate + Turnstile* | `{email,password,full_name,date_of_birth:"YYYY-MM-DD",gender,city,turnstile_token?}` | `{ user, message }` (201) |
| POST | `/auth/verify-email` | No | `{token}` | `{ message }` |
| POST | `/auth/resend-verification` | Bearer | — | `{ message }` |
| POST | `/auth/login` | No + rate | `{email,password}` | `{ user, profile, access_token }` + refresh cookie |
| POST | `/auth/refresh` | Cookie | — | `{ user, access_token }` + rotated cookie |
| POST | `/auth/logout` | Cookie | — | `{ message }` + clears cookie |
| POST | `/auth/logout-all` | Bearer | — | `{ message }` + clears cookie |
| POST | `/auth/forgot-password` | No + rate + Turnstile* | `{email}` | `{ message }` (generic) |
| POST | `/auth/reset-password` | No | `{token,password}` | `{ message }` |
| POST | `/auth/change-password` | Bearer + rate | `{current_password,new_password}` | `{ message }` |
| POST | `/auth/change-email` | Bearer + rate | `{new_email,password}` | `{ ...user, message }` |
| DELETE | `/auth/account` | Bearer + rate | `{password}` | `{ message }` |

\*Turnstile only when `TURNSTILE_ENABLED=true`.

**Validation notes**
- `email`: valid email (trim/lowercased).
- `password`: 8-72 chars.
- `full_name`: 2-100 chars. `city`: 2-100 chars.
- `gender`: `male | female | non_binary | prefer_not_to_say | other`.
- `date_of_birth`: real `YYYY-MM-DD`; must be 18+ for register.

**User shape**
```json
{ "id":"uuid","email":"...","email_verified":true,"account_status":"active|unverified|suspended|deleted","created_at":"..." }
```

## 3.3 Users / profile
| Method | Path | Auth | Request | Response data |
|---|---|---|---|---|
| GET | `/users/me` | Bearer | — | `{ user, profile, interests }` |
| PATCH | `/users/me` | Bearer | any of `{full_name,gender,city,bio,profile_image,interests}` (>=1 field) | `{ profile, interests }` |
| GET | `/users/:id` | No | — | public profile |
| POST | `/users/:id/block` | Bearer | — | `{ blocked_user_id, blocked, already_blocked }` |
| DELETE | `/users/:id/block` | Bearer | — | `{ blocked_user_id, blocked:false }` |

**Public profile shape:** `{id, full_name, gender, city, bio, profile_image, interests, member_since}`.  
**Interests:** array of category IDs (UUID), max 20.

## 3.4 Categories
| Method | Path | Auth | Response data |
|---|---|---|---|
| GET | `/categories` | No | `{ categories: [{id,name,description}] }` |

## 3.5 Activities
| Method | Path | Auth | Request | Response data |
|---|---|---|---|---|
| GET | `/activities` | Optional | query: `city,category_id,date(YYYY-MM-DD),search,available_only,cursor,limit` | `{ activities: [...], next_cursor: string|null }` |
| GET | `/activities/mine` | Bearer | — | `{ activities: [...] }` |
| POST | `/activities` | Bearer + verified + rate + Turnstile* | create body (below) | activity (201) |
| GET | `/activities/:id` | Optional | — | activity |
| PATCH | `/activities/:id` | Bearer (host) | partial body | activity |
| POST | `/activities/:id/cancel` | Bearer (host) | — | activity (`cancelled`) |
| POST | `/activities/:id/complete` | Bearer (host) | — | activity (`completed`) |
| GET | `/activities/:id/location` | Bearer (host/approved participant) | — | exact location + directions |

**Create body**
```json
{
  "category_id":"uuid",
  "title":"...",
  "description":"...",
  "activity_image":"https://... (optional|null)",
  "city":"...",
  "start_time":"2026-12-20T10:00:00+05:30",
  "end_time":"2026-12-20T12:00:00+05:30 (optional|null)",
  "timezone":"Asia/Kolkata (optional, IANA)",
  "max_participants":10,
  "joining_method":"instant|host_approval",
  "status":"draft|published (optional)",
  "location": {
    "place_name":"...",
    "address":"...",
    "latitude": 17.385,
    "longitude": 78.4867,
    "location_instructions":"... (optional|null)"
  }
}
```

**Activity response (public-safe)**
```json
{
  "id":"uuid",
  "host": {"id":"uuid","full_name":"...","city":"...","profile_image":null},
  "category": {"id":"uuid","name":"..."},
  "title":"...","description":"...","activity_image":null,
  "city":"...","start_time":"...","end_time":null,"timezone":"Asia/Kolkata",
  "max_participants":10,"joining_method":"instant","status":"published",
  "approved_count":2,"seats_left":8,"created_at":"...",
  "coarse_location": {"latitude":17.39,"longitude":78.49}
}
```
*Exact address/coordinates are NOT in this response.*

**Exact location response**
```json
{
  "place_name":"...","address":"...","latitude":17.385,"longitude":78.4867,
  "location_instructions":null,
  "directions_url":"https://www.google.com/maps/dir/?api=1&destination=17.385,78.4867"
}
```

**Discovery notes**
- `available_only=true` filters to joinable activities.
- `next_cursor` -> pass as `cursor` for next page.
- `date` is `YYYY-MM-DD`.

## 3.6 Participation
| Method | Path | Auth | Response data |
|---|---|---|---|
| POST | `/activities/:id/join` | Bearer + verified | `{ activity_id, user_id, status, approved_count, max_participants, seats_left }` (201) |
| POST | `/activities/:id/leave` | Bearer | same shape (`status` reflects leave/cancel) |
| GET | `/activities/:id/participants` | Bearer (host or approved participant) | `{ participants: [...] }` |
| GET | `/activities/:id/requests` | Bearer (host) | `{ requests: [...] }` |
| POST | `/activities/:id/requests/:userId/approve` | Bearer (host) | join-state shape |
| POST | `/activities/:id/requests/:userId/reject` | Bearer (host) | join-state shape |
| DELETE | `/activities/:id/participants/:userId` | Bearer (host) | join-state shape |

**Behavior rules**
- `instant` join => `approved` immediately (if seats available).
- `host_approval` join => `pending`.
- Host cannot join/leave own activity.
- Blocked users cannot join.
- Full/closed/started/not-published states return clear 4xx errors.

## 3.7 Chat (REST + Socket.IO)
### REST
| Method | Path | Auth | Request | Response data |
|---|---|---|---|---|
| GET | `/activities/:id/messages` | Bearer (host/approved member) | query `cursor`, `limit` (1-100, default 30) | `{ messages: [...], next_cursor }` |
| DELETE | `/activities/:id/messages/:messageId` | Bearer (sender or host) | — | `{ activity_id, message_id }` |

**Message shape**
```json
{
  "id":"uuid","activity_id":"uuid",
  "sender":{"id":"uuid","full_name":"...","profile_image":null},
  "message":"hello (or null when deleted)",
  "is_deleted":false,
  "created_at":"..."
}
```

### Socket.IO
- **Namespace/URL:** same server origin (Socket.IO default path). CORS uses same `CORS_ORIGIN`.
- **Connect auth:** pass JWT access token in handshake: `io(API_BASE, { auth: { token: accessToken } })`.
- **Client -> server events (with ack):**
  - `chat:join` `{activity_id}` -> `{ok:true,data:{activity_id}}`
  - `chat:leave` `{activity_id}` -> `{ok:true,data:{activity_id}}`
  - `message:send` `{activity_id,message}` -> `{ok:true,data:<message>}` (message is persisted then broadcast)
  - `message:delete` `{activity_id,message_id}` -> `{ok:true,data:{activity_id,message_id}}`
- **Server -> client events:**
  - `message:new` -> message object
  - `message:deleted` -> `{activity_id,message_id}`
  - `chat:closed` -> `{activity_id,reason}` (`cancelled|completed`)
  - `chat:evicted` -> `{activity_id,reason}` (`left|removed|rejected` etc.)
- **Rules:** membership checked per action; blocked users denied; max 1000 chars; 10 messages / 10 seconds per socket; closed activity chat is read-only.

## 3.8 Reports
| Method | Path | Auth | Request body | Response data |
|---|---|---|---|---|
| POST | `/reports` | Bearer + rate | exactly one target + `{report_category, description?}` | report (201) |

**Body**
```json
{
  "reported_user_id":"uuid (optional)",
  "activity_id":"uuid (optional)",
  "message_id":"uuid (optional)",
  "report_category":"spam|fake_activity|harassment|inappropriate_content|unsafe_behavior|other",
  "description":"optional, max 500/1000 per schema"
}
```
*Exactly one target required. Duplicate same target by same reporter within 24h => 409.*

## 3.9 Admin (role = admin)
| Method | Path | Auth | Request | Response data |
|---|---|---|---|---|
| GET | `/admin/reports` | Bearer + admin | query `status?,limit?` | `{ reports: [...] }` |
| PATCH | `/admin/reports/:id` | Bearer + admin | `{status}` | `{ report }` |
| PATCH | `/admin/users/:id/status` | Bearer + admin | `{status:"suspended"|"active", reason?}` | `{ user, changed }` |
| POST | `/admin/activities/:id/take-down` | Bearer + admin | `{reason?}` | `{ activity, already_taken_down }` |
| POST | `/admin/messages/:id/take-down` | Bearer + admin | `{reason?}` | `{ message, already_taken_down }` |

*Admin actions write audit logs. Suspending a user revokes sessions.*

---

## 4. Frontend plan (curated, implementation-ready)

## Phase 0 — Foundation (must do first)
- **App setup:** Vite React (TS recommended), router, query/state setup, env (`VITE_API_URL`, `VITE_TURNSTILE_SITE_KEY`).
- **API client:** single fetch/axios wrapper; `credentials: include`; attach bearer token; parse `{success,data,error}`; normalize errors.
- **Session bootstrap:** on load call `POST /auth/refresh`; store `{accessToken,user,profile}` in memory; 401 refresh-retry-once interceptor.
- **Guards:** Public, AuthRequired, VerifiedRequired, AdminRequired.
- **UI system:** layout, form inputs, button, toast, modal/confirm, empty/error/skeleton states.
- **Done when:** refresh restores session; protected route redirects cleanly.

## Phase 1 — Auth & account entry
- **Screens:** Register, Login, Verify Email (read token from URL), Resend verification, Forgot password, Reset password.
- **Backend mapping:** all `/auth/*` endpoints above.
- **UX rules:** show field-level validation errors from `details`; handle 409 email-in-use, 401 invalid credentials, 429 rate-limited, 503 turnstile unavailable.
- **Done when:** user can register→verify→login→refresh→logout.

## Phase 2 — Profile & account settings
- **Screens:** My Profile (view/edit), Public Profile, Settings.
- **Settings actions:** change password, change email (warn: will require re-verification + logout), delete account (password + confirm), logout/logout-all.
- **Backend mapping:** `/users/me`, `/users/:id`, `/auth/change-password`, `/auth/change-email`, `/auth/delete-account`.
- **Done when:** profile edits persist; sensitive actions clear local session correctly.

## Phase 3 — Discovery & activity management
- **Screens:** Discover feed, Activity detail, Create activity, Edit activity, My hosted activities.
- **Discover UI:** city/category/date/search/available_only filters; “Load more” using `next_cursor`.
- **Detail UI:** show coarse area only; show exact location button/panel only when authorized (call `/location` on demand).
- **Host UI:** create/edit/cancel/complete; draft/published state.
- **Backend mapping:** `/categories`, `/activities`, `/activities/mine`, `/activities/:id`, `/activities/:id/location`.
- **Done when:** host can publish activity; others can discover and view it.

## Phase 4 — Join/participation
- **Screens/components:** Join/Leave CTA, host requests panel, participants panel.
- **Backend mapping:** join/leave/participants/requests/approve/reject/remove endpoints.
- **UX rules:** reflect `pending` vs `approved`; show seats left; handle full/conflict/not-verified/blocked errors.
- **Done when:** instant and host-approval flows both work end-to-end.

## Phase 5 — Chat
- **Screens:** Activity chat (authorized members only).
- **Data flow:** initial history via REST; live updates via Socket.IO; delete via socket or REST.
- **Realtime handling:** connect with current access token; re-connect on token refresh; join room on open; leave on unmount; handle `chat:closed` and `chat:evicted`.
- **Done when:** two members can chat live; delete/evict/closed states behave correctly.

## Phase 6 — Safety & admin
- **Screens:** Report dialog (from profile/activity/message), block/unblock action, Admin reports/moderation panel.
- **Backend mapping:** `/reports`, block endpoints, `/admin/*`.
- **UX rules:** admin-only nav; confirm destructive moderation actions; show audit/result messages.
- **Done when:** report submitted; admin can review/suspend/take down.

## Phase 7 — Release readiness
- Frontend E2E smoke (manual/Playwright): register→verify→login→create→discover→join→approve→chat→report→admin.
- Handle edge states: expired token, rate limit, turnstile unavailable, DB unavailable, blocked user, activity closed.
- Production config: API URL, CORS origin, `TRUST_PROXY=true` behind proxy, Turnstile site/secret keys, Sentry DSN, Brevo verified sender/domain, rotate secrets (V5), run V2/V3.

---

## 5. Frontend backlog (suggested tickets)

1. API client + auth bootstrap/refresh interceptor.
2. Auth pages (register/login/verify/forgot/reset) + Turnstile widget hookup.
3. Profile page + edit + settings (password/email/delete/logout-all).
4. Categories + discover list + filters + pagination.
5. Activity create/edit/detail + exact-location authorized view.
6. Join/leave + host request/participant management.
7. Chat history + Socket.IO realtime + delete/closed/evicted handling.
8. Report/block UI + admin moderation panel.
9. Error/empty/loading states + E2E smoke pass.

---

## 6. Backend run/test quick reference

```bash
npm install
cp .env.example .env   # fill values
npm run migrate
npm run dev            # http://localhost:4000/api/v1/health

# tests (separate TEST_DATABASE_URL, name must end with _test)
npm run verify
npm run test:coverage
```

*For local Windows/Node+Neon stability, use `NODE_OPTIONS=--no-network-family-autoselection` when running tests/server locally if IPv6 causes hangs.*












