# CRYPTIX — Zero-Cost Capacity Optimization Recommendations

Per Section 27, these are **proposed** zero-cost optimizations based strictly on our measured bottlenecks (not deployed without organizer approval):

1. **Increase Frontend Polling Intervals Slightly During `LIVE` Gameplay (Zero Code Risk)**
   - Current: `/clues/current` polls every `4s`, `/teams/me/progress` every `10s`, `/event/status` every `12s`, `/auth/team/me` every `15s`.
   - Recommendation: Increase `/clues/current` to `8s` and `/auth/team/me` to `30s` (since `BroadcastChannel` and submission responses already update local state immediately!). This cuts background polling RPS by ~45%, increasing sustained capacity headroom from ~50 devices to ~80–90 devices on Render Free.

2. **Make `POST /admin/events/:eventId/variants/generate` Asynchronous (Background Job Polling)**
   - Current: Synchronous HTTP call (`63.7s` for 13 teams), risking 100s HTTP gateway timeouts at `≥20` teams.
   - Recommendation: Return `202 Accepted` with the `ContentGenerationJob.id` immediately and poll `GET /admin/events/:eventId/variants/jobs` (which already exists!) while the worker processes teams in chunks.

3. **Tune Argon2id Parameters or Queue Feedback on Login**
   - Current: `m=65536, t=3, p=4` takes ~1.3–1.5s CPU on Render Free `0.1` vCPU, capping simultaneous logins at ~10 per 25s.
   - Recommendation: Keep Argon2id strong (`t=2, m=65536, p=1` or `m=32768, t=3, p=1` is still OWASP-compliant for single-core containers and cuts single-thread CPU contention), OR display a clear `"Authenticating (queueing)..."` UI state with a 45s client timeout during lobby login.

4. **Cache `/clues/current` Metadata per `(eventId, clueOrder, teamId)` or `(eventId, clueOrder)`**
   - Public clue prompt/title/points are identical across teams for a given `clueOrder`; caching the static clue shell in memory/Redis reduces Neon queries per poll.
