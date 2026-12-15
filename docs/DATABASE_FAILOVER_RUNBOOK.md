# CRYPTIX — Database Failover Runbook

## 1. Failure Detection & Fencing Policy
- **Automatic failover is disabled** unless the primary writer can be strictly fenced and the standby's committed LSN is verified.
- Transient connectivity errors or Neon cold starts are distinguished from sustained outages via `/api/v1/health/ready` checks.

## 2. Controlled Manual Failover Procedure
1. **Activate Emergency Maintenance**: Call `POST /api/v1/admin/system/maintenance` (`{ "enabled": true, "reason": "Database recovery in progress" }`) to halt new scoring transactions across all backend replicas immediately.
2. **Pause Authoritative Event Clock** (if primary is reachable) or record outage start timestamp in operational log so fair time compensation can be applied upon recovery.
3. **Fence Previous Primary**: Revoke primary writer credentials / disable primary endpoint in provider console.
4. **Verify Standby Position**: Confirm standby LSN / latest committed `Solve` and `Submission` records.
5. **Promote Standby & Update `DATABASE_URL`**: Point backend instances to the promoted database and restart/reinitialize connection pools.
6. **Verify Invariants**: Confirm `Team.score == SUM(Solve.awardedPoints)` across all teams before disabling maintenance mode and resuming the event.

## 3. Recovery Objectives (Asynchronous Replication / Backup)
- **RPO**: Non-zero under asynchronous replication (0–several seconds of uncommitted/unreplicated tail); up to backup interval if restoring from `pg_dump`.
- **RTO**: Target `< 5 minutes` for controlled manual promotion; `< 2 minutes` for local `pg_dump` restore (verified locally in `scripts/backup-and-verify.ps1`).
