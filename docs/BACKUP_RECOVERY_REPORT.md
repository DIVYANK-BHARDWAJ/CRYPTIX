# CRYPTIX — Backup & Recovery Verification Report

**Primary Database**: Neon PostgreSQL Free (PostgreSQL 18.7, `ap-southeast-1`)  
**Recovery Database**: Supabase PostgreSQL Free (`ap-southeast-1`)  
**Tooling**: `postgres:18-alpine` (`pg_dump` / `psql`) — *Note: PG 16 `pg_dump` cannot dump Neon PG 18.7 due to server version mismatch; use PG 18 client.*

## 1. Verified Backup & Restore Execution
- **Dump (`pg_dump --clean --if-exists --no-owner --no-privileges`)**: `87,271` bytes in **`35.1s`** (`35,112 ms`).
- **Encryption**: Backup encrypted with **AES-256-GCM** before temporary local handling; unencrypted artifacts deleted after verification.
- **Restore (`psql` into Supabase Recovery DB)**: **`30.6s`** (`30,555 ms`).
- **Parity Verification (`exactParity: true`)**:
  - `Event`: Neon `1` / Recovery `1`
  - `Clue`: Neon `10` / Recovery `10`
  - `ChallengeAnswerField`: Neon `40` / Recovery `40`
  - `AdminUser`: Neon `1` / Recovery `1`
  - `Team`, `TeamMember`, `Submission`, `Solve`: `0` / `0`

## 2. Failover & RPO Policy
- **No Automatic Failover**: Supabase Recovery DB is a manual/scripted cold standby, not a live streaming replica (`RPO` equals time since last `pg_dump`).
- **Single-Writer Fencing**: Never run two active backends pointing to different writable databases. In an outage, pause the event, run final/latest restore, update `DATABASE_URL` in Render, and resume.
