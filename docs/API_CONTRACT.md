# CRYPTIX API Contract

Base Prefix: `/api/v1`

## Error Response Convention

All errors return a consistent JSON structure (`ApiErrorResponse`):

```json
{
  "statusCode": 400,
  "errorCode": "VALIDATION_ERROR",
  "message": "Validation failed",
  "correlationId": "uuid-v4",
  "timestamp": "2026-12-15T14:30:00.000Z",
  "path": "/api/v1/..."
}
```

---

## Implemented Endpoints (Phase 01 & Phase 02)

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health/live` | Public | Process liveness probe. Returns `200 OK` with uptime. |
| `GET` | `/api/v1/health/ready` | Public | Readiness probe. Runs `SELECT 1` against PostgreSQL; returns `200 OK` or `503 Service Unavailable`. |
| `POST` | `/api/v1/auth/team/login` | Public | Authenticate team (`teamCode`, `credential`, optional `eventId`); sets `cryptix_team_session` + `cryptix_csrf`. |
| `POST` | `/api/v1/auth/team/logout` | Team + CSRF | Revoke current team session and clear cookie (`204 No Content`). |
| `GET` | `/api/v1/auth/team/me` | Team | Return authenticated team profile (no `credentialHash`). |
| `POST` | `/api/v1/auth/admin/login` | Public | Authenticate admin (`username`, `password`); sets `cryptix_admin_session` + `cryptix_csrf`. |
| `POST` | `/api/v1/auth/admin/logout` | Admin + CSRF | Revoke current admin session and clear cookie (`204 No Content`). |
| `GET` | `/api/v1/auth/admin/me` | Admin | Return authenticated admin profile and role. |
| `GET` | `/api/v1/event/status` | Public | Lightweight authoritative event status and server-synchronized timing. |
| `GET` | `/api/v1/clues/current` | Team | Current authorized clue + safe resource metadata (`WAITING`/`ACTIVE`/`PAUSED`/`FINISHED`/`EXPIRED`/`CANCELLED`/`DISQUALIFIED`). |
| `POST` | `/api/v1/clues/answer` | Team + CSRF | Idempotent, row-locked answer submission (`clueId`, `answer`, `requestId`). |
| `GET` | `/api/v1/teams/me/progress` | Team | Authoritative team progress, `Solve`-backed score, and optional rank. |
| `GET` | `/api/v1/teams/me/results` | Team | Authenticated team's published official rank & qualification status. |
| `GET` | `/api/v1/admin/events/:eventId/leaderboard` | Admin | Live or finalized official leaderboard with global ranking & filters. |
| `GET` | `/api/v1/admin/events/:eventId/integrity` | Admin | Reconcile `Team.score` / `currentClueOrder` against immutable `Solve` records. |
| `POST` | `/api/v1/admin/events/:eventId/results/finalize` | Admin + CSRF | Atomically snapshot immutable `EventResult` and `TeamResult` rows. |
| `POST` | `/api/v1/admin/events/:eventId/results/publish` | Admin + CSRF | Publish finalized official results to participants. |
| `GET` | `/api/v1/admin/events/:eventId/results/export` | Admin | Export immutable official CSV (`leaderboard`, `qualified`, `eliminated`, `disqualified`, `challenge-performance`, `summary`). |

---

## Planned Endpoints (Phase 03+)

*Note: The endpoints below are documented as the target contract and are NOT yet implemented.*

### Participant (Resource Delivery)
- `GET /api/v1/clues/current/resources/:resourceId` — Issues short-lived signed S3 URL if the resource belongs to the team's current clue.

### Administration (Admin Session + Role Guard Required)
- `GET /api/v1/admin/dashboard` — Live operational summary.
- `GET /api/v1/admin/events` / `POST /api/v1/admin/events` / `PATCH /api/v1/admin/events/:id`
- `POST /api/v1/admin/events/:id/prepare` | `start` | `pause` | `resume` | `end`
- `GET /api/v1/admin/teams` / `POST /api/v1/admin/teams` / `POST /api/v1/admin/teams/import` / `GET /api/v1/admin/teams/:id`
- `GET /api/v1/admin/clues` / `POST /api/v1/admin/clues` / `PATCH /api/v1/admin/clues/:id` / `POST /api/v1/admin/clues/:id/resources`
- `GET /api/v1/admin/submissions`
- `GET /api/v1/admin/leaderboard`
- `GET /api/v1/admin/export`
- `GET /api/v1/admin/audit`
