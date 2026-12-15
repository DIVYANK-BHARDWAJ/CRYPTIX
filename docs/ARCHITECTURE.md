# CRYPTIX System Architecture

## 1. Architectural Overview

CRYPTIX is a **modular monolith** built with a single NestJS backend (`apps/api`), a single React + Vite frontend (`apps/web`), a shared TypeScript types package (`packages/shared`), PostgreSQL 16 as the sole transactional store, and S3-compatible private object storage (MinIO locally) for forensic evidence files.

## 2. Backend Module Responsibilities (`apps/api/src/`)

| Module | Responsibility |
| --- | --- |
| `config` | Zod-based startup environment validation (`env.validation.ts`). |
| `prisma` | Global Prisma client lifecycle, connection pooling, and health probe. |
| `common` | Correlation IDs, structured logging with secret redaction, global exception filter, auth/role decorators. |
| `health` | `/api/v1/health/live` and `/api/v1/health/ready` endpoints. |
| `auth` | *(Phase 02)* Team & Admin Argon2id authentication, revocable HttpOnly session management. |
| `events` | *(Phase 02)* Competition lifecycle (`DRAFT` -> `READY` -> `LIVE` <-> `PAUSED` -> `FINISHED`). |
| `teams` | *(Phase 02)* Team registration, CSV import, progress tracking. |
| `clues` | *(Phase 02)* Clue authoring, publishing, HMAC-SHA256 answer digest management. |
| `submissions` | *(Phase 02)* Idempotent answer submission, normalization, timing validation. |
| `scoring` | *(Phase 02)* Immutable `Solve` creation, active elapsed time calculation. |
| `leaderboard` | *(Phase 02)* Deterministic ranking (`score DESC`, `elapsedMilliseconds ASC`, `firstCorrectAt ASC`, `teamId ASC`). |
| `resources` | *(Phase 02)* Private S3 pre-signed URL generation & checksum metadata. |
| `admin` | *(Phase 02/03)* Administrative orchestration endpoints. |
| `audit` | *(Phase 02)* Immutable `AdminAuditLog` recording. |

## 3. Database Relationships & Deletion Policy

- **Deletion & Archival Policy**: Historical competition records (`Event`, `Team`, `Clue`, `Resource`, `Submission`, `Solve`, `EventPause`, `AdminAuditLog`) use `onDelete: Restrict` foreign keys. Events and clues cannot be accidentally cascade-deleted once teams/submissions/solves exist; clues are transitioned to `ARCHIVED` instead.
- **UTC Timestamps**: All `DateTime` columns use `@db.Timestamptz(3)` stored in UTC.

## 4. Request Lifecycle

1. `CorrelationIdMiddleware` assigns or propagates `X-Correlation-ID`.
2. `Helmet`, `cookie-parser`, CORS, and `1mb` JSON body limit execute at the Express layer.
3. `ThrottlerGuard` enforces rate limits (bypassed for `/health/*`).
4. `ValidationPipe` strips unknown properties (`whitelist: true`) and rejects non-whitelisted fields (`forbidNonWhitelisted: true`).
5. `LoggingInterceptor` logs structured JSON with `durationMs`, `statusCode`, and redacted payloads.
6. `GlobalExceptionFilter` normalizes all errors into `ApiErrorResponse` and strips stack traces in production.

## 5. Transaction & Concurrency Strategy (Phase 02 Design)

### Concurrent Answer Submissions
- Every submission carries a client-generated `requestId` enforced by `@@unique([teamId, requestId])`.
- Inside `prisma.$transaction` (`ReadCommitted` or `RepeatableRead` + explicit row lock):
  1. Acquire `SELECT ... FOR UPDATE` on the `Team` row (and read `Event` state) to serialize concurrent submissions from the same team.
  2. Verify `Event.status === 'LIVE'` and `serverNow <= Event.endsAt` (with `Event.endsAt` shifted forward on each resume by pause duration).
  3. Verify `team.status` is `REGISTERED` or `ACTIVE`, and `clue.order === team.currentClueOrder`.
  4. Insert `Submission`. If `requestId` already exists, return the idempotent recorded result.
  5. If correct, insert `Solve` (protected by `@@unique([teamId, clueId])`) and atomically increment `Team.score` and `Team.currentClueOrder` (or mark `COMPLETED` on the final clue).

### Synchronization with Admin Pause / End
- Admin state transitions (`pause`, `resume`, `end`) lock the `Event` row with `FOR UPDATE` and increment `Event.version`.
- If an answer submission transaction commits after `Event` transitions to `PAUSED` or `FINISHED`, the `Event` check inside the submission transaction rejects it with `REJECTED_EVENT_NOT_LIVE` or `REJECTED_EVENT_EXPIRED`.
- **Deadline Boundary**: `serverNow <= event.endsAt` is accepted; `serverNow > event.endsAt` is rejected.

## 6. Performance Considerations

- Target: 250 concurrent active clients (500 stretch), p95 < 500ms for non-download API requests.
- Evidence files are stored in private S3-compatible object storage and delivered via short-lived authorized signed URLs, avoiding Node.js memory buffering.
- Composite indexes cover all hot paths: team auth, active clue lookup, submission idempotency, solve uniqueness, and leaderboard sorting.
