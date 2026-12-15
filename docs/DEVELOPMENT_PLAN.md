# CRYPTIX Development Plan

## Completed: Phase 01 & 01.1 — Project Foundation, Verification & Hardening

- Monorepo initialized with npm workspaces (`apps/api`, `apps/web`, `packages/shared`).
- Docker Compose configured and verified with PostgreSQL 16 (port `5433` to avoid host port `5432` collisions) and MinIO (`cgr.dev/chainguard/minio:latest`) with private `cryptix-evidence` bucket initialization (`npm run s3:init`).
- Normalized Prisma PostgreSQL schema migrated (`20261215000000_init`), including composite cross-event FKs on `Submission`/`Solve` and `Session_subject_identity_check` `CHECK` constraint, plus idempotent development seed.
- NestJS modular monolith configured with Zod env validation, Helmet, CORS, Throttler, Correlation IDs, structured logging with secret redaction, global exception filter, and `/api/v1/health/{live,ready}` endpoints.
- React + Vite + Tailwind + TanStack Query + React Router frontend foundation with routes `/`, `/play`, `/admin`, `/admin/login`.
- Compatible security patches applied (`@nestjs/common`/`@nestjs/core` `10.4.22`, `react-router-dom` `7.18.7`); 15 remaining NestJS 10 / Zod 3 transitive advisories documented (mitigated via `1mb` body limit, non-prod Swagger, and env-only Zod validation).
- Unit tests (8 API, 2 Web) and live PostgreSQL integration tests (6 API E2E) verified passing.

## Completed: Phase 02 — Secure Authentication & Transactional Competition Engine

- Strengthened `Solve -> Submission` composite FK (`20261215153000_solve_composite_fk`) preventing same-event cross-team/cross-clue `Solve` mismatches.
- Implemented `SessionService` (256-bit tokens, HMAC-SHA256 DB hashes, rotation, expiration, revocation), double-submit CSRF protection, `TeamAuthGuard`, `AdminAuthGuard`, `RolesGuard`, and session-aware `CryptixThrottlerGuard`.
- Implemented `CompetitionClockService`, `EventStateService`, and `GET /api/v1/event/status`.
- Implemented `AnswerNormalizationService`, `AnswerValidationService` (domain-separated HMAC-SHA256), `GET /api/v1/clues/current`, `POST /api/v1/clues/answer`, and `GET /api/v1/teams/me/progress`.
- Extended `apps/api/prisma/seed.ts` with 10 fictional development clues, 4 teams, and 2 dev admins.
- Integrated minimal React + TanStack Query UI for team/admin login, session restoration, clue display, answer submission with `requestId` retry, and server-synchronized countdown.
- Verified with 19 unit tests and 14 PostgreSQL integration/concurrency/security tests (Tests A–G).

## Completed: Phase 03 — Administrative Command Center & Event Management

- Removed `AdminRole` (`SUPER_ADMIN`, `EVENT_ADMIN`, `VIEWER`) and `RolesGuard` in favor of a unified `ADMIN` model (`20261215180000_phase03_admin_command_center`).
- Added PostgreSQL partial unique index `Event_single_active_competition_idx`, `AdminAuditLog_actor_check` (`ADMIN` vs `SYSTEM`), `Event.qualificationCount`, `Event.finalizedAt`, and `Clue.organizerNotes`.
- Implemented CLI admin provisioning (`admin:create`, `admin:reset-password`, `admin:deactivate`).
- Hardened CSRF (separate session-bound `cryptix_team_csrf` / `cryptix_admin_csrf` + `Origin` validation) and throttling (validated session tracking).
- Implemented full Admin APIs (dashboard, events, readiness with staged MinIO verification, lifecycle transitions, auto-finalization, teams, bulk CSV import, credential recovery, session revocation, disqualification, challenges, answer tester, atomic reorder, submissions, audit logs, CSV exports).
- Built the complete Admin Command Center React UI (`/admin/*`) and verified with 24 unit tests, 18 PostgreSQL integration/concurrency tests, and Playwright browser E2E verification.

## Completed: Master Prompt 04 — Administrative Verification, Official Leaderboard, Qualification Engine & Premium Participant Experience

- Verified unified `ADMIN` authorization (zero obsolete role hierarchy references remain) and administrative concurrency tests (A–J).
- Added immutable `EventResult` and `TeamResult` models (`20261215200000_phase04_official_results`).
- Implemented `ScoreIntegrityService`, `RankingService` (deterministic score -> active elapsed ms -> server timestamp -> teamId), `LeaderboardService`, and `ResultFinalizationService` (automatic generation on event end/expiry, explicit idempotent publication, official CSV exports).
- Implemented Admin Leaderboard (`/admin/events/:eventId/leaderboard`) and Dashboard Challenge Analytics.
- Built the premium participant experience (`/`, `/play/login`, `/play/lobby`, `/play/investigation`, `/play/completed`, `/play/results`) with monotonic `CompetitionTimer`, multi-tab `BroadcastChannel` sync, network recovery, and responsive mobile layout.
- Verified with 27 unit tests, 20 PostgreSQL integration/concurrency tests (including 50-team preliminary perf run), and full 10-challenge Playwright browser rehearsal with 11 visual screenshots.

## Completed: Master Prompt 05 — V4 Production Question Bank, Secure Evidence Delivery & Deterministic Variants

- Extended Prisma schema (`20261216001000_phase05_variants_and_evidence`) with `ChallengeAnswerField`, `ChallengeVariant`, `VariantAnswerField`, `VariantResource`, `ContentGenerationJob`, `Event.submissionCooldownSeconds`, `Event.contentVersion`, and `Team.lastIncorrectSubmissionAt`.
- Built deterministic V4 evidence generator & independent solver (`puzzles/generators/cryptix_v4_pipeline.py`) producing 10 NEXORA Technologies cases with 40 structured fields, 20 two-page PDFs, 10 expanded multi-sheet XLSX workbooks, 5 expanded JSON datasets (40–84 records), 5 `1200x750` PNG artifacts, and zero audio files.
- Implemented `StructuredAnswerValidatorService` (strict currency minor-unit, integer, fixed-decimal, percentage, unordered set, and identifier validators) and domain-separated HMAC-SHA256 `VariantAnswerField` digests.
- Implemented `EvidenceStorageService` + AWS SigV4 presigned URLs in `S3StorageService`, `GET /api/v1/clues/current/resources/:resourceId/download`, `GET /api/v1/teams/me/notebook`, and 3-second configurable incorrect-submission cooldown.
- Updated `InvestigationWorkspacePage` with dynamic structured forms, functional signed MinIO downloads, and the read-only Investigation Notebook; updated `AdminCluesPage` with V4 import, variant generation, MinIO checksum verification, and signed resource previews.
- Verified with 35 unit tests (32 API, 3 Web), 100-team scale generation test (1,000 variants / 4,000 resources), PostgreSQL + real MinIO integration tests, and full Playwright browser rehearsal.

## Remaining Roadmap

1. **Master Prompt 06**: Production load testing (250–500 clients via k6), dependency vulnerability remediation, production deployment, backups, monitoring, and final competition rehearsal.

## Known Risks

- Shared campus Wi-Fi NATs: Mitigated in Phase 02 by keying gameplay rate limits on authenticated `teamId` / `sessionId` rather than IP alone.
- Windows local Docker/PostgreSQL availability during CI or developer onboarding.
