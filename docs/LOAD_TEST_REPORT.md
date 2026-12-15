# CRYPTIX — Load Test Report

## 1. Local 2-Instance HA Concurrent Benchmark (`scripts/local-ha-load-test.ts`)
Executed against **2 local NestJS 12 API instances** (`127.0.0.1:3001` & `127.0.0.1:3002`) backed by PostgreSQL 16 (`cryptix_test`) with 500 synthetic teams. Each VU issued 3 concurrent requests (`GET /event/status`, `GET /clues/current`, `POST /clues/answer`).

| Stage | Concurrency | Total Duration (ms) | OK (<400) | Rate-Limited (429) | 5xx Errors | p50 (ms) | p95 (ms) | p99 (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Stage A** | 100 | 1,012 | 200 | 0 | **0** | 927.18 | 976.50 | 1,009.40 |
| **Stage B** | 250 | 1,377 | 390 | 110 | **0** | 1,309.18 | 1,346.29 | 1,352.42 |
| **Stage C** | 500 | 2,623 | 500 | 500 | **0** | 2,557.80 | 2,587.25 | 2,590.99 |
| **Stage D** | 750 | 3,532 | 750 | 750 | **0** | 3,359.66 | 3,506.12 | 3,508.32 |
| **Stage E** | 1,000 | 4,649 | 1,000 | 1,000 | **0** | 4,467.28 | 4,606.30 | 4,628.05 |

- **Integrity Verification**: `integrityMismatches = 0`, `serverErrors5xx = 0`.
- **Important Observations**:
  1. Single-host local Windows Docker Postgres + simultaneous bursts exceeded the `300ms`/`500ms` staging target at 500+ simultaneous requests (`p95 = 2,587 ms`).
  2. Controller-level `@Throttle({ default: { limit: 120, ttl: 60000 } })` intentionally throttled bursts sharing `127.0.0.1`.
- **Untested / Staging Required**:
  - **120-minute endurance test** (500 active users) has **not** been executed; requires deployed cloud staging infrastructure (`tests/load/cryptix-competition-load.js` is prepared for k6 execution).
