# CRYPTIX Competition Engine Specification

## 1. Authentication & Session Lifecycle

- **Team Login (`POST /api/v1/auth/team/login`)**: Normalizes `teamCode` (`trim().toUpperCase()`), resolves the target event (explicit `eventId` or unique active event), verifies `credential` via Argon2id (with dummy hash verification on unknown codes), rejects `DISQUALIFIED` teams, rotates any prior team session cookie, and issues `cryptix_team_session` (`HttpOnly`, `SameSite=Lax`, `Path=/api/v1`, `Secure` in production) + `cryptix_csrf`.
- **Admin Login (`POST /api/v1/auth/admin/login`)**: Verifies `username` and `password` via Argon2id, rejects inactive accounts, and issues an independent `cryptix_admin_session` cookie.
- **Session Storage**: Raw tokens are 256-bit `crypto.randomBytes(32).toString('base64url')`; only keyed HMAC-SHA256 hashes (`Session.tokenHash`) are stored in PostgreSQL, enforced by `Session_subject_identity_check`.

## 2. CSRF & Rate-Limiting Strategy

- **CSRF**: Double-submit cookie (`cryptix_csrf`) compared in constant time (`crypto.timingSafeEqual`) against `X-CSRF-Token` on all authenticated `POST`/`PUT`/`PATCH`/`DELETE` requests.
- **Rate Limiting**: `CryptixThrottlerGuard` keys buckets by `team:<id>` / `team-sess:<sha256_prefix>` (or `admin:<id>` / `admin-sess:<sha256_prefix>`) so 200+ participants behind one campus Wi-Fi NAT IP do not throttle each other. In-memory storage is single-instance scoped; multi-instance deployments require a shared store in a later phase.

## 3. Event State Machine & Clock Semantics

- **Legal Transitions**: `DRAFT -> READY -> LIVE <-> PAUSED -> FINISHED` (plus `-> CANCELLED` from non-terminal states).
- **Deadline Semantics**: `endsAt = startedAt + durationSeconds * 1000 + totalPausedMilliseconds`. A submission is accepted **only** when `acceptedAt < endsAt` (`serverNow.getTime() < endsAt.getTime()`). At the exact deadline (`acceptedAt >= endsAt`), submissions are rejected with `409 EVENT_EXPIRED`.

## 4. Answer Normalization & Validation

- **Normalization (`AnswerNormalizationService`)**: Applies Unicode NFC normalization (`normalize('NFC')`), enforces max length (`512` chars) and non-empty normalized output, and supports `EXACT`, `CASE_INSENSITIVE`, `TRIM_CASE_INSENSITIVE`, and `ALPHANUMERIC_UPPER`.
- **Digest Format (`AnswerValidationService`)**: Domain-separated HMAC-SHA256 over `${clueId}:${normalizationMode}:${normalizedAnswer}` using `ANSWER_HMAC_SECRET`, compared in constant time (`crypto.timingSafeEqual`).

## 5. Transaction Boundaries, Lock Ordering & Idempotency

Inside `SubmissionsService.submitAnswer` (`prisma.$transaction`):
1. `SELECT id FROM "Event" WHERE id = $eventId::uuid FOR SHARE` — allows concurrent submissions across independent teams while mutually excluding admin `FOR UPDATE` (`pause`/`resume`/`end`).
2. `SELECT id FROM "Team" WHERE id = $teamId::uuid FOR UPDATE` — serializes concurrent submissions from the same team.
3. Check `Submission` by `(teamId, requestId)` **before** state/deadline checks so idempotent retries after expiry/completion recover the original outcome. If `clueId` or `submittedAnswer` differs, return `409 IDEMPOTENCY_CONFLICT`.
4. Capture `acceptedAt = new Date()` **after** acquiring locks.
5. Validate event status, deadline (`acceptedAt < endsAt`), team eligibility, and `clue.id === dto.clueId` (`409 STALE_CLUE` otherwise).
6. Persist `Submission`; if correct, create `Solve` (protected by `@@unique([teamId, clueId])` and composite FK `(eventId, teamId, clueId, submissionId)`) and atomically increment `Team.score` and `Team.currentClueOrder` (or set `Team.status = COMPLETED` and `completedAt = acceptedAt` on the final clue).

## 6. Concurrency Test Results (`competition.e2e-spec.ts`)

- **Test A** (20 simultaneous correct submissions, distinct `requestId`s, same team): 1 `200 CORRECT`, 19 `409 STALE_CLUE`, `Solve` count = 1, `score` = 100.
- **Test B** (20 simultaneous identical submissions, same `requestId`): all 20 returned `200 CORRECT`, `Submission` count = 1, `Solve` count = 1, `score` = 100.
- **Test C** (50 independent teams submitting concurrently): all 50 returned `200 CORRECT`, total `Solve` count = 50.
- **Tests D & E** (race submission vs `pauseEvent` / `endEvent`): deterministic `200` or `409`; subsequent requests rejected with `EVENT_PAUSED` / `EVENT_FINISHED`.
- **Test F** (mid-transaction failure): full rollback, 0 orphan `Submission` or `Solve` rows.
- **Test G** (retry after completion): recovered original `FINISHED` outcome without duplicate points.

## 7. Official Ranking, Qualification & Result Finalization

- **Ranking Policy (`RankingService`)**: Eligible participating teams (at least 1 accepted submission; excluding `DISQUALIFIED` and `NOT_PARTICIPATED`) are ranked by: (1) higher `totalScore` (sum of `Solve.awardedPoints`, max score computed dynamically from `PUBLISHED` clues), (2) lower `lastCorrectSolveElapsedMs`, (3) earlier `lastCorrectSolveAt`, (4) immutable `teamId`. Zero-score participating teams do not tie-break on login time.
- **Qualification (`QualificationStatus`)**: Top `qualificationCount` eligible participating teams receive `QUALIFIED`; remaining eligible participating teams receive `ELIMINATED`.
- **Result Finalization & Publication (`ResultFinalizationService`)**: Automatically triggered on `endEvent` / `finalizeExpiredEvents` (preserving `FINISHED` if generation fails) and callable via `POST /results/finalize`. Requires `ScoreIntegrityService` verification (`Team.score === SUM(Solve.awardedPoints)`). Results remain private until `POST /results/publish`.
