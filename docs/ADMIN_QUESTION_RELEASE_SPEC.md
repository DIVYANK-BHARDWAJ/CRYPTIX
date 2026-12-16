# CRYPTIX — Admin-Controlled Sequential Question Release Specification

## 1. Overview
CRYPTIX enforces administrator-controlled sequential question release (`LOCKED -> RELEASED -> CLOSED`) across all 10 challenges (`Q01` through `Q10`). Participants cannot view future challenges, download future evidence, or submit answers to locked or closed challenges.

## 2. Database Schema & Invariants
- Enum `ClueReleaseStatus`: `LOCKED`, `RELEASED`, `CLOSED` (`apps/api/prisma/schema.prisma`).
- `Clue` columns: `releaseStatus` (default `LOCKED`), `releasedAt`, `closedAt`, `releasedByAdminId`, `closedByAdminId`.
- Partial unique index `Clue_eventId_single_released_idx` on `"Clue" ("eventId") WHERE "releaseStatus" = 'RELEASED'` guarantees at most one question is active per event at the PostgreSQL level.
- Migration: `apps/api/prisma/migrations/20261217023000_add_admin_question_release/migration.sql`.

## 3. State Machine & Endpoints
- **Question Control Summary**: `GET /api/v1/admin/events/:eventId/question-control`
- **Release Question**: `POST /api/v1/admin/events/:eventId/clues/:clueId/release`
  - Requires `EventStatus.LIVE` and sequential order (all prior published questions must be `CLOSED`).
  - Idempotent if the target question is already `RELEASED`.
  - Invalidates `cryptix:event-meta:${eventId}`, `cryptix:released-clue:${eventId}`, and `cryptix:released-clue-full:${eventId}` in `SharedCacheService`.
- **Close Question**: `POST /api/v1/admin/events/:eventId/clues/:clueId/close`
  - Transitions `RELEASED -> CLOSED` and logs unsolved team count (`unsolvedZeroMarkTeams`).
  - Teams that did not solve the question receive `0` marks and remain `TeamStatus.ACTIVE` (non-eliminatory progression).

## 4. Participant States
- `GET /api/v1/clues/state` and `GET /api/v1/clues/current` return:
  - `WAITING_FOR_QUESTION` when no clue is currently `RELEASED`.
  - `SOLVED_WAITING` when the team has already solved the currently `RELEASED` clue.
  - `ACTIVE` with the single `RELEASED` clue and team-specific signed evidence URLs when unsolved.
- Question 10 (`Emergency_Board_Directive.pdf` in `puzzles/generators/cryptix_v4_pipeline.py`) embeds the verified baseline audit inputs (`q1_unrestricted`, `q4_exposure`, `q2_mrr`, `q1_reserve`) so any team can solve Q10 independently without prior solves.
