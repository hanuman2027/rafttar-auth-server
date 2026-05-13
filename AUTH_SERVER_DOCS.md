# Rafftar Auth Server — Complete Reference

## Overview

Single Express/TypeScript microservice that owns all authentication, identity, session management, OTP, invitation, organization, and user operations for the Rafftar platform.

**Stack:** Express · TypeScript · OvernightJS · Drizzle ORM · PostgreSQL · Zod · Winston · Swagger · Azmarq SMS

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Copy env
cp .env.example .env
# Fill in DATABASE_URL, JWT secrets, Azmarq keys, SMTP

# 3. Push schema to DB
npm run db:push

# 4. Start dev server
npm run dev

# Swagger UI → http://localhost:4000/api/v1/docs
# Health check → http://localhost:4000/health
```

---

## Project Structure

```
src/
├── config/         — Typed config from env vars
├── controllers/    — OvernightJS controllers (routes + Swagger annotations)
│   ├── AuthController.ts
│   ├── OtpController.ts
│   ├── SessionController.ts
│   ├── InvitationController.ts
│   ├── OrganizationController.ts
│   └── UserController.ts
├── db/
│   ├── index.ts    — Drizzle client + PG pool
│   └── schema/auth/ — 5 table definitions (organizations, users, sessions, otpChallenges, invitations)
├── middleware/
│   ├── auth.middleware.ts       — JWT verify + session DB check
│   ├── rateLimiter.middleware.ts — Per-route rate limiters
│   ├── validate.middleware.ts    — Zod schema middleware factory
│   └── errorHandler.middleware.ts
├── services/       — Business logic (no Express objects)
├── validators/     — Zod schemas for all request bodies
├── utils/
│   ├── jwt.ts      — signAccessToken, signRefreshToken, verify*
│   ├── hash.ts     — bcrypt, SHA-256, generateSecureToken, generateOtp
│   ├── logger.ts   — Winston (daily rotating files + console)
│   └── response.ts — Typed API response helpers
├── swagger/        — swagger-jsdoc spec builder
├── types/          — Shared types, AppError class
├── app.ts          — OvernightJS Server bootstrap
└── server.ts       — Entry point, graceful shutdown
```

---

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | ✅ | PostgreSQL connection string |
| `JWT_ACCESS_SECRET` | ✅ | Min 64 chars |
| `JWT_REFRESH_SECRET` | ✅ | Min 64 chars |
| `JWT_ACCESS_EXPIRES_IN` | — | Default `15m` |
| `JWT_REFRESH_EXPIRES_IN` | — | Default `7d` |
| `JWT_ISSUER` | — | Default `rafftar-auth-server` |
| `AZMARQ_API_KEY` | ✅ | Azmarq SMS API key |
| `AZMARQ_API_BASE_URL` | — | Default `https://api.azmarq.com/v1` |
| `AZMARQ_SENDER_ID` | — | Default `RAFFTAR` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | ✅ | Email config |
| `REDIS_URL` | — | Default `redis://localhost:6379` |
| `ALLOWED_ORIGINS` | — | Comma-separated CORS origins |
| `OTP_TTL_SECONDS` | — | Default `120` |
| `OTP_MAX_ATTEMPTS` | — | Default `10` |
| `INVITE_TOKEN_EXPIRES_HOURS` | — | Default `72` |
| `PASSWORD_RESET_EXPIRES_MINUTES` | — | Default `60` |

---

## JWT Audience Strategy

Access tokens carry an `aud` claim scoped to the platform. Other microservices must verify this claim when consuming the token.

| Platform | `aud` claim | `iss` claim |
|---|---|---|
| Buyer app | `rafftar-buyer` | `rafftar-auth-server` |
| Seller app | `rafftar-seller` | `rafftar-auth-server` |
| Admin panel | `rafftar-admin` | `rafftar-auth-server` |
| Refresh token | `rafftar-auth` | `rafftar-auth-server` |

**Access token claims:**
```json
{
  "sub": "user-uuid",
  "email": "user@example.com",
  "orgId": "org-uuid",
  "platform": "seller",
  "isPlatformAdmin": false,
  "hasSellerAccess": true,
  "hasBuyerAccess": false,
  "sessionId": "session-uuid",
  "aud": "rafftar-seller",
  "iss": "rafftar-auth-server",
  "iat": 1700000000,
  "exp": 1700000900
}
```

**SDK usage in other microservices:**
```ts
// The SDK verifies aud + iss automatically
app.use('/api/orders', auth.require({ platform: 'seller' }))
```

---

## All Endpoints

### Auth — `/api/v1/auth`

| Method | Path | Auth | Rate Limit | Description |
|---|---|---|---|---|
| POST | `/auth/register` | Public | 5/hr per IP | Register buyer or seller |
| POST | `/auth/login` | Public | 10/15min per email | Login, returns token pair |
| POST | `/auth/logout` | Bearer | — | Revoke current session |
| POST | `/auth/refresh` | Public | 60/15min | Rotate refresh token |
| GET | `/auth/me` | Bearer | — | Get current user |
| PUT | `/auth/me` | Bearer | — | Update profile |
| POST | `/auth/email/verify` | Public | — | Verify email with token |
| POST | `/auth/email/resend` | Bearer | — | Resend verification email |
| POST | `/auth/password/forgot` | Public | 5/hr per email | Request reset email |
| POST | `/auth/password/reset` | Public | — | Reset with token |
| POST | `/auth/password/change` | Bearer | — | Change password (revokes other sessions) |

### OTP — `/api/v1/otp`

| Method | Path | Auth | Rate Limit | Description |
|---|---|---|---|---|
| POST | `/otp/send` | Public | 3/min per phone | Send 6-digit OTP via Azmarq SMS |
| POST | `/otp/verify` | Public | 10/10min per phone | Verify OTP (max 10 wrong attempts) |

### Sessions — `/api/v1/sessions`

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/sessions` | Bearer | List active sessions (all devices) |
| DELETE | `/sessions/:id` | Bearer | Revoke specific session |
| DELETE | `/sessions?platform=buyer` | Bearer | Revoke all (or platform-scoped) |

### Invitations — `/api/v1/invitations`

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/invitations` | Seller Bearer | Create admin_invite or team_invite |
| GET | `/invitations` | Seller Bearer | List org invitations (paginated) |
| GET | `/invitations/:token` | Public | Get invite details (for accept page) |
| POST | `/invitations/:token/accept` | Public | 8-step accept sequence |
| POST | `/invitations/:id/revoke` | Seller Bearer | Revoke pending invitation |

### Organizations — `/api/v1/organizations`

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/organizations` | Admin Bearer | Create org |
| GET | `/organizations` | Admin Bearer | List orgs (paginated + filtered) |
| GET | `/organizations/:id` | Any Bearer | Get org by ID |
| PUT | `/organizations/:id` | Admin Bearer | Update org |
| PATCH | `/organizations/:id/status` | Admin Bearer | Change status (suspending revokes all member sessions) |
| GET | `/organizations/:id/members` | Any Bearer | List org members |
| DELETE | `/organizations/:id` | Admin Bearer | Soft delete |

### Users — `/api/v1/users` *(Platform admin only)*

| Method | Path | Description |
|---|---|---|
| GET | `/users` | List users (paginated + search) |
| GET | `/users/:id` | Get user |
| PUT | `/users/:id` | Update user fields |
| POST | `/users/:id/deactivate` | Deactivate + revoke all sessions |
| POST | `/users/:id/activate` | Re-activate user |
| DELETE | `/users/:id` | Soft delete (never hard delete) |

---

## Security Patterns

| Pattern | Implementation |
|---|---|
| Hashes only | `password_hash`, `refresh_token_hash`, `otp_hash`, `password_reset_token_hash` — never raw |
| Hard expiries | Every token has `*_expires_at` enforced regardless of revoke flag |
| Soft delete | `users.deleted_at`, `organizations.deleted_at` — no hard delete (audit/legal) |
| Per-platform revocation | `sessions.platform` allows killing buyer sessions without touching seller |
| Anti-hijack | Invite accept checks `invited_email` matches incoming email |
| Platform admin short-circuit | `is_platform_admin = true` bypasses all platform access checks |
| Constant-time password check | Compare always runs even for non-existent users (dummy hash) |
| OTP brute-force | `otp_challenges.attempts >= 10` locks the OTP challenge |

---

## Rate Limiting Summary

| Endpoint | Window | Max |
|---|---|---|
| Global | 15 min | 300 req |
| Login | 15 min | 10 req per email |
| Register | 1 hour | 5 req per IP |
| OTP send | 1 min | 3 req per phone |
| OTP verify | 10 min | 10 req per phone |
| Password reset | 1 hour | 5 req per email |
| Token refresh | 15 min | 60 req |

---

## Next Step: `rafftar_auth_sdk`

The SDK wraps this server for consumption by all other microservices:

```ts
import { RafftarAuth } from '@rafftar/auth-sdk'

const auth = new RafftarAuth({
  authServerUrl: process.env.AUTH_SERVER_URL,
  // SDK verifies JWT locally using public key or shared secret
  // Falls back to /auth/verify only on local verification failure
})

// Drop-in Express middleware
app.use('/api/orders', auth.require({ platform: 'seller' }))

// Inside route handler
app.get('/orders', auth.require(), (req, res) => {
  const { userId, orgId, hasSellerAccess } = req.user
})

// Admin guard
app.use('/admin', auth.require({ isAdmin: true }))
```

SDK will expose: `middleware()`, `require(options)`, `verify(token, platform)`, `getUser(userId)`.

---

## Open Tech Debt (from schema)

- `users.invite_*` columns are legacy — new code uses `invitations` table. Migration to drop them pending.
- `organizations.owner_user_id` FK is migration-level only (circular import with users).
- `roles.department_id` / `user_roles.department_id` FK to departments is migration-level only.
- Role inheritance depth is unbounded — app-level cycle detection needed.
- No effective permissions cache — Gate-2 query joins 4 tables on every request. Add materialized view when load justifies it.
