# CRYPTIX Administrator Guide

CRYPTIX uses **one unified administrator category (`ADMIN`)**. Every active administrator account has identical operational permissions; individual accounts exist for accountability and audit attribution. Public administrator registration is disabled.

## 1. Administrator Account Provisioning (CLI)

Run from the repository root (passwords are prompted with hidden input and never accepted as CLI arguments):

- Create an administrator: `npm run admin:create`
- Reset an administrator password (revokes active sessions): `npm run admin:reset-password`
- Deactivate an administrator (revokes active sessions): `npm run admin:deactivate`

## 2. Administrator Login & Navigation

Sign in at `/admin/login`. The Command Center provides:
- **Overview** (`/admin`): Live metrics, server timer, per-clue solve distribution, readiness summary, and recent audit activity.
- **Competitions** (`/admin/events`): Create competitions (`DRAFT`) and edit configuration (`durationSeconds`, `expectedClueCount`, `qualificationCount`, `participantInstructions`) prior to start.
- **Teams** (`/admin/events/:eventId/teams`): Single team registration, 5-step Bulk CSV Import (template download, upload, server validation, atomic import, one-time credential CSV download), and live team monitoring.
- **Team Detail** (`/admin/events/:eventId/teams/:teamId`): Submission/solve timeline (IST), Credential Reset, Session Revocation, and Disqualification (all requiring a mandatory audit reason).
- **Challenges** (`/admin/events/:eventId/clues`): Create/edit challenges, replace accepted answers (HMAC-SHA256), test candidate answers, reorder atomically (Move Up / Move Down), and publish/unpublish prior to event start.
- **Event Control** (`/admin/events/:eventId/control`): Readiness checklist, `Prepare`, `Return to Draft`, `Start`, `Pause`, `Resume`, `End`, and `Cancel` controls.
- **Submissions** (`/admin/events/:eventId/submissions`): Read-only paginated submission history.
- **Audit Logs** (`/admin/events/:eventId/audit`): Read-only `ADMIN` and `SYSTEM` audit trail.
- **Exports** (`/admin/events/:eventId/exports`): Formula-injection-safe CSV exports (`team-registration`, `team-progress`, `submissions`, `summary`).

## 3. Competition Integrity Rules

- Only one competition may be `LIVE` or `PAUSED` at a time.
- Once started (`LIVE`, `PAUSED`, `FINISHED`), competition configuration, challenges, accepted answers, and team registration are locked.
- Administrators cannot edit scores, advance `currentClueOrder`, or delete submissions/solves.
- Evidence upload & signed participant delivery (Phase 06) and official qualification leaderboard (Phase 04) remain pending.
