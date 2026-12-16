# CRYPTIX — Final Competition Organizer Runbook

## 1. Pre-Event Checklist (30–60 Minutes Before Start)
1. **Verify Primary & Standby Health**:
   - Primary: `https://cryptix-api.onrender.com/api/v1/health/ready` -> `status: "ok"`
   - Standby: `https://cryptix-api-backup.onrender.com/api/v1/health/ready` -> `status: "ok"`
   - Frontend: `https://cryptix-frontend.onrender.com`
2. **Run Encrypted Pre-Event Backup**:
   - GitHub Actions -> **Encrypted Database Backup** (`.github/workflows/db-backup.yml`) -> **Run workflow**.
3. **Verify Readiness & Question Bank**:
   - Log into `/admin/login`.
   - Open `CRYPTIX — The Founders Crisis` -> **Event Control** -> confirm all readiness checks are `PASS`.
   - Confirm all 10 questions are `PUBLISHED`, `LOCKED`, and team variants + S3 evidence checksums are verified.

## 2. Live Competition Operation
1. Click **Prepare Event** (`DRAFT -> READY`).
2. Click **Start Event** (`READY -> LIVE`).
3. In **Question Control Centre**, click **Release** on `Q01`.
4. Monitor live solves (`Solved X/Y`). When the window for `Q01` ends, click **Close Question** -> **Confirm Close** (unsolved teams receive 0 marks and remain `ACTIVE`), then click **Release** on `Q02`.
5. Repeat sequentially through `Q10`.
6. Use **Pause** / **Resume** only for organizer emergencies (pause durations are automatically subtracted from `effectiveSolveDurationMs`).

## 3. Post-Event Finalization & Exports
1. Click **End Event** (or wait for global clock expiry) to finalize official rankings (`score DESC`, `cumulativeEffectiveSolveDurationMs ASC`, `lastCorrectSolveAt ASC`, `teamId ASC`).
2. Download all 4 official CSV exports from **Event Control** / **Exports**:
   - `team-progress`
   - `submissions`
   - `per-question-results`
   - `timing-matrix`

## 4. Emergency Standby Failover
- If `cryptix-api.onrender.com` becomes unavailable, instruct participants and admins to open:
  `https://cryptix-frontend.onrender.com/?api=backup`
- All sessions, scores, and evidence remain intact in shared Neon PostgreSQL, Upstash Redis, and Supabase S3.
