# CRYPTIX — Authoritative Timing, Scoring & Ranking Specification

## 1. Zero Marks for Unsolved Questions
- No marks are awarded unless a team records a verified `Solve` row inside PostgreSQL for that question.
- Closing a question (`RELEASED -> CLOSED`) leaves unsolved teams with `0` points for that question and keeps `TeamStatus.ACTIVE`.
- Score integrity (`apps/api/src/leaderboard/score-integrity.service.ts`) verifies `Team.score === SUM(Solve.awardedPoints)` and `Team.currentClueOrder >= 1`.

## 2. Authoritative Submission Timestamps & Effective Solve Duration
- Every `Solve` records:
  - `firstCorrectAt`: authoritative server UTC timestamp when the accepted submission committed.
  - `elapsedMilliseconds`: event-level active elapsed time at solve.
  - `effectiveSolveDurationMs`: `max(0, acceptedAt - releasedAt - overlappingPauseMs)`, subtracting any `EventPause` intervals overlapping `[releasedAt, acceptedAt]`.

## 3. Deterministic Ranking Tie-Breakers
Rankings (`apps/api/src/leaderboard/leaderboard.service.ts`) sort teams by:
1. `score DESC`
2. `cumulativeEffectiveSolveDurationMs ASC` (sum of `effectiveSolveDurationMs ?? elapsedMilliseconds` across solves)
3. `lastCorrectSolveAt ASC`
4. `teamId ASC`

## 4. Official CSV Exports
Available from `AdminController` (`apps/api/src/admin/admin.controller.ts`) and the Admin Event Control UI:
1. `GET /api/v1/admin/events/:eventId/export?type=team-progress`
2. `GET /api/v1/admin/events/:eventId/export?type=submissions`
3. `GET /api/v1/admin/events/:eventId/export/per-question-results`
4. `GET /api/v1/admin/events/:eventId/export/timing-matrix` (per-team Q01–Q10 timestamps, durations, and points matrix)
