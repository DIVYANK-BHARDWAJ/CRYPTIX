# CRYPTIX — Event-Day Operational Runbook

## 1. Pre-Event Checklist (T-60 Minutes)
1. Verify Neon/PostgreSQL, Redis, and R2/MinIO quotas and `/api/v1/health/ready` on all backend instances.
2. Run `npm run content:verify -- --eventId=<UUID>` and `npm run content:readiness -- --eventId=<UUID>`.
3. Take a pre-event PostgreSQL snapshot (`scripts/backup-and-verify.ps1`).
4. Distribute generated team credentials; encourage teams to authenticate into `/play/lobby` 15 minutes early.

## 2. During the Event
- Monitor `/api/v1/health/details` (error rate, p95 latency, Argon2 queue, cache hit ratio) and `/admin/events/<UUID>` dashboard.
- If a critical infrastructure fault occurs, activate emergency maintenance:
  `POST /api/v1/admin/system/maintenance` with `{ "enabled": true, "reason": "..." }` and pause the event clock if DB is reachable.

## 3. Post-Event Closing
1. Verify event completion (`FINISHED`) and run `GET /api/v1/admin/events/<UUID>/integrity`.
2. Review and publish official results (`POST /api/v1/admin/events/<UUID>/results/publish`).
3. Export official CSVs (`leaderboard`, `qualified`, `challenge-performance`, `summary`).
4. Execute final database backup and restore verification.
