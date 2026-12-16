# CRYPTIX — Disaster Recovery Drill Report

## 1. Executed Backup & Recovery Drill (Neon PG 18 -> AES-256-GCM -> Supabase Recovery DB)
- **Source**: Neon PostgreSQL (`neondb`, PostgreSQL 18.7) via `postgres:18-alpine` `pg_dump`.
- **Target**: Supabase Recovery PostgreSQL (`postgres`).
- **Encryption**: AES-256-GCM encrypted archive (`128,433 bytes`, SHA-256 `7bc1e96e21f6f5da538e0f3e33f90a96ccaa0432ac1409cef2b13d3bd6f620c7`).
- **Timings**:
  - Dump duration: `16,456 ms`
  - Restore duration: `46,988 ms`
- **Row-Count Parity Verification**:
  - Source parity vector: `2|12|2|100|10000|10000`
  - Recovery parity vector: `2|12|2|100|10000|10000`
  - Exact parity: `true`

## 2. Conclusion
Encrypted backup creation, checksum verification, decryption, and full schema+data restoration onto Supabase Recovery PostgreSQL completed with exact row-count parity.
