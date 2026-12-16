# CRYPTIX — Maximum Concurrent User Capacity Report

**Commit Verified:** `331fb0275a921d30729f0f2f18f3d40eb6c017cf`  
**Infrastructure:** Render Free Static Site + Render Free Web Service (0.1 shared vCPU, 512 MB RAM) + Neon Free PostgreSQL + Supabase Free S3 (`cryptix-vault`) + Upstash Free Redis (`control-only`)

---

## 1. Executive Summary & Certified Capacity Limits

| Capacity Metric | Measured Limit | Notes |
|---|---|---|
| **Maximum tested individual concurrent users (burst)** | **100** | 697/700 OK, 0.43% err, 0 integrity errors |
| **Maximum verified Tier B concurrent users (burst)** | **20** | 3/3 repeatability passed (`readP95 ≤ 1396 ms`, `subP95 ≤ 1996.2 ms`, 0% err) |
| **Maximum verified sustainable concurrent users (5-min polling)** | **50** | 6,656/6,656 reads (`p95 = 500.5 ms`), 50/50 submissions (`0` err) |
| **Maximum recommended operational users (with safety headroom)** | **25–50 devices** | Safe for 50 participants on 13–25 devices; 50 devices viable if logins staggered |
| **Maximum simultaneous Argon2id logins (25s window)** | **10** | 10/10 OK (`p95 = 15.1 s`); 14/20 at 20 users |
| **Maximum simultaneous registrations (25s window)** | **5** | 5/5 OK (`p95 = 22.1 s`, capacity cap enforced); 6/12 at cap 10 |
| **Maximum concurrent evidence download users tested** | **13 teams (52 files)** | 52/52 OK (`0` err), sign `p95 = 977.2 ms`, S3 `p95 = 414.7 ms` |
| **First concurrency level with HTTP errors (burst)** | **90** | 5/630 errors (0.79%); intermittent 4/350 (1.14%) observed once at 50u burst |
| **Database / Scoring Integrity Violations** | **0** | Across 10,000+ requests and all stages, zero score/progression corruption |

---

## 2. Progressive Concurrency Ladder (1 User = 1 Team = 1 Session)

| Users | Teams | Duration (ms) | Total Req | OK | Err | Err % | RPS | Read p95 (ms) | Sub p95 (ms) | Integrity Err | Tier | Pass |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | 1 | 2,735 | 7 | 7 | 0 | 0.00% | 2.56 | 905.9 | 98.0 | 0 | TIER_B | PASS |
| 5 | 5 | 2,332 | 35 | 35 | 0 | 0.00% | 15.01 | 547.8 | 590.0 | 0 | TIER_B | PASS |
| 10 | 10 | 3,262 | 70 | 70 | 0 | 0.00% | 21.46 | 452.5 | 908.2 | 0 | TIER_B | PASS |
| 15 | 15 | 5,223 | 105 | 105 | 0 | 0.00% | 20.10 | 901.4 | 1072.6 | 0 | TIER_B | PASS |
| 20 | 20 | 6,518 | 140 | 140 | 0 | 0.00% | 21.48 | 1295.1 | 1894.1 | 0 | TIER_B | PASS |
| 25 | 25 | 9,356 | 175 | 175 | 0 | 0.00% | 18.70 | 1703.2 | 2197.7 | 0 | TIER_C | FAIL |
| 30 | 30 | 8,426 | 210 | 210 | 0 | 0.00% | 24.92 | 1990.0 | 2396.3 | 0 | TIER_C | FAIL |
| 35 | 35 | 11,851 | 245 | 245 | 0 | 0.00% | 20.67 | 2605.2 | 3194.7 | 0 | TIER_C | FAIL |
| 40 | 40 | 10,896 | 280 | 280 | 0 | 0.00% | 25.70 | 2097.1 | 2896.9 | 0 | TIER_C | FAIL |
| 45 | 45 | 15,815 | 315 | 315 | 0 | 0.00% | 19.92 | 3298.4 | 4096.3 | 0 | TIER_C | FAIL |
| 50 | 50 | 15,572 | 350 | 350 | 0 | 0.00% | 22.48 | 3601.1 | 3988.0 | 0 | TIER_C | FAIL |
| 60 | 60 | 18,234 | 420 | 420 | 0 | 0.00% | 23.03 | 4702.0 | 4901.3 | 0 | TIER_C | FAIL |
| 70 | 70 | 20,897 | 490 | 490 | 0 | 0.00% | 23.45 | 5000.4 | 4786.5 | 0 | TIER_C | FAIL |
| 80 | 80 | 22,364 | 560 | 560 | 0 | 0.00% | 25.04 | 4729.9 | 4707.1 | 0 | TIER_C | FAIL |
| 90 | 90 | 27,465 | 630 | 625 | 5 | 0.79% | 22.94 | 6997.8 | 7494.0 | 0 | TIER_C | FAIL |
| 100 | 100 | 30,971 | 700 | 697 | 3 | 0.43% | 22.60 | 8500.3 | 6882.5 | 0 | TIER_C | FAIL |

---

## 3. Capacity Visualizations (Measured Data)

```mermaid
xychart-beta
    title "Concurrent Users vs Read & Submission p95 Latency (ms)"
    x-axis [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100]
    y-axis "p95 Latency (ms)" 0 --> 9000
    line [905.9, 547.8, 452.5, 901.4, 1295.1, 1703.2, 1990.0, 2605.2, 2097.1, 3298.4, 3601.1, 4702.0, 5000.4, 4729.9, 6997.8, 8500.3]
    line [98.0, 590.0, 908.2, 1072.6, 1894.1, 2197.7, 2396.3, 3194.7, 2896.9, 4096.3, 3988.0, 4901.3, 4786.5, 4707.1, 7494.0, 6882.5]
```

```mermaid
xychart-beta
    title "Concurrent Users vs Throughput (Requests/sec)"
    x-axis [1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100]
    y-axis "Throughput (RPS)" 0 --> 30
    bar [2.56, 15.01, 21.46, 20.10, 21.48, 18.70, 24.92, 20.67, 25.70, 19.92, 22.48, 23.03, 23.45, 25.04, 22.94, 22.60]
```

```mermaid
xychart-beta
    title "Sustained 5-Minute Gameplay Read p95 Latency (20u vs 50u)"
    x-axis [1, 2, 3, 4, 5]
    y-axis "Read p95 (ms)" 0 --> 1800
    line [424.3, 319.3, 316.2, 311.5, 303.5]
    line [1590.7, 285.9, 304.8, 280.1, 300.0]
```
