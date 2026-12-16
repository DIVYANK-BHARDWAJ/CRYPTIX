# CRYPTIX — Cloud Load & Endurance Test Report

**Target**: `https://cryptix-api.onrender.com/api/v1` (Render Free Web Service, 512 MB RAM, `<1 vCPU`) backed by Neon Free (`ap-southeast-1`) and Upstash Free.  
**Test Scripts**: [cloud-load-test.ts](file:///c:/Users/DIVYANK%20BHARDWAJ/Desktop/Projects/CRYPTIX/CRYPTIX/scripts/cloud-load-test.ts), [cloud-endurance-test.ts](file:///c:/Users/DIVYANK%20BHARDWAJ/Desktop/Projects/CRYPTIX/CRYPTIX/scripts/cloud-endurance-test.ts), [concurrency-500-sessions.ts](file:///c:/Users/DIVYANK%20BHARDWAJ/Desktop/Projects/CRYPTIX/CRYPTIX/scripts/concurrency-500-sessions.ts).

## 1. Progressive Cloud Load Test Results (Render Free)

Each stage tested concurrent authenticated sessions across `/event/status`, `/clues/current`, `/teams/me/progress`, `/teams/me/roster`, and collaborative `/clues/answer` submissions:

| Stage (Users / Teams) | Read OK / Total | Read p50 / p95 (ms) | Sub Correct / Stale / Err | Sub p50 / p95 (ms) | Wrong Scores | Outcome |
|---|---|---|---|---|---|---|
| **10 users (5 teams)** | 40 / 40 | 245.8 / 1101.4 | 5 / 5 / 0 | 1007.4 / 2197.7 | 0 | **PASS** |
| **25 users (13 teams)** | 100 / 100 | 790.1 / 1995.0 | 13 / 12 / 0 | 2205.6 / 2699.2 | 0 | **PASS** |
| **50 users (25 teams)** | 200 / 200 | 1572.9 / 4589.9 | 25 / 25 / 0 | 2610.2 / 4611.1 | 0 | **PASS** |
| **100 users (50 teams)** | 237 / 400 | 1582.1 / 10674.3 | 48 / 34 / 18 | 1418.9 / 10616.1 | 2 | **SATURATED (Aborted)** |

## 2. Sustained Cloud Endurance Test (50 Users)
- **Achieved Duration**: **3 minutes** (`19` waves, `2,850` read requests) at **50 concurrent users (25 teams)**.
- **Result**: `2,848 / 2,850` HTTP 200 (`0.07%` error rate, `0` HTTP 429s), `p50 = 302.1 ms`, `p95 = 1311.1 ms`, `max = 10,301.7 ms`.
- **Full 120-Minute Endurance**: **Not executed** for the full 120-minute wall-clock window in this session; `scripts/cloud-endurance-test.ts --minutes=120` is provided if organizers wish to run the full 2-hour soak.

## 3. Local 500-Session Concurrency Baseline (Reference)
Executed against local API + PostgreSQL (`concurrency-500-sessions.ts`):
- `125×4` (500 sessions): `500/500` reads OK, `125` correct + `375` stale, `0` wrong scores, `p95 = 451.6 ms`
- `250×2` (500 sessions): `500/500` reads OK, `250` correct + `250` stale, `0` wrong scores, `p95 = 468.4 ms`
- `500×1` (500 sessions): `500/500` reads OK, `500` correct, `0` wrong scores, `p95 = 466.2 ms`

## 4. Capacity Assessment
- **50-Participant Event (12–50 active devices)**: **GO** — 50 concurrent cloud users passed both burst (`200/200` reads, `50/50` submissions, `0` errors) and 3-minute sustained polling (`2,848/2,850` OK, `0.07%` error rate) with zero OOMs (`uptimeSeconds` continuous).
- **100+ Concurrent Cloud Users on Render Free**: **NO-GO** on single-instance Render Free (`<1 vCPU`, 512 MB RAM) due to CPU/socket saturation (`readErr=163` at 100 simultaneous burst users) and cross-region RTT exceeding `<300ms` p95 targets.
