# CRYPTIX Production Security Checklist

## Implemented Controls

- [x] Unified `ADMIN` model with Argon2id password hashing and `isActive` enforcement.
- [x] CLI-only administrator provisioning (`admin:create`, `admin:reset-password`, `admin:deactivate`) with hidden password prompts.
- [x] Separate `HttpOnly` session cookies (`cryptix_team_session`, `cryptix_admin_session`) and separate session-bound CSRF cookies (`cryptix_team_csrf`, `cryptix_admin_csrf`) with `Origin` validation.
- [x] Validated session tracking in `CryptixThrottlerGuard` (forged cookies fall back to IP tracking).
- [x] `Cache-Control: no-store` on all administrative responses and credential exports.
- [x] CSV formula-injection neutralization (`'`, `"`) on all CSV exports.
- [x] MinIO image pinned to immutable SHA-256 digest in `docker-compose.yml`.
- [x] Composite foreign keys (`Solve -> Submission`), partial unique index (`Event_single_active_competition_idx`), and `AdminAuditLog_actor_check`.

## Production Deployment Blockers & Pending Items

- [ ] **Unresolved Dependency Advisories**: 15 production advisories (5 moderate, 10 high) remain in NestJS 10 transitive dependencies (`express@4`, `body-parser`, `multer`, `path-to-regexp`, `qs`, `js-yaml`, `lodash`, `file-type`) and `zod@3.x` (requiring breaking major upgrades to NestJS 12 / Zod 4). Evaluate upgrading before public deployment.
- [ ] **In-Memory Rate Limiter**: `CryptixThrottlerGuard` uses single-instance memory; multi-instance deployments require a shared store.
- [ ] **Phase 04–09 Pending**: Official leaderboard/qualification engine (Phase 04), full participant UI (Phase 05), evidence upload & signed delivery (Phase 06), production puzzles (Phase 07), and k6 250–500 client load testing (Phase 09).
