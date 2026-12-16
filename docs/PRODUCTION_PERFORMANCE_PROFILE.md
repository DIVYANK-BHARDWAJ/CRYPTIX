# CRYPTIX — Production Performance Profile

1. **Hot Path Before `42aeb57`:**
   - Every authenticated request ran a 3-table Prisma JOIN + `_count.solves` subquery in `SessionService.validateTeamSession`.
   - `GET /clues/current` ran an uncached `ChallengeVariant` + `VariantResource` query on every 4s poll.
   - Frontend polled `/clues/current` (4s), `/teams/me/progress` (10s), `/event/status` (12s), `/auth/team/me` (15s) = **~30 req/min/user**.
   - Evidence downloads required 4 separate API calls to sign URLs.
2. **Hot Path After `42aeb57`:**
   - `SessionService.validateTeamSession` hits a bounded 2s in-memory LRU cache (`max 2,000` entries, invalidated on `submitAnswer` and `revoke*`), cutting Neon session queries by >70% under bursts.
   - `ChallengeVariant` metadata is cached 300s per `(clueId, teamId)`.
   - Adaptive polling reduces steady-state polling to **~13 req/min/user** (-57%).
   - `GET /clues/current/resources/download-all` signs all 4 evidence URLs in 1 request.
3. **Remaining Bottleneck:** Render Free `0.1` shared vCPU (`~25–27 req/s` burst ceiling; `~1.3–1.5s` per Argon2id hash).
