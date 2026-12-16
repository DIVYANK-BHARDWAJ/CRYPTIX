# CRYPTIX — Production Endurance Report

| Test Run | Commit | Users | Duration | Reads OK / Err | Subs OK / Err | Overall Read p50 / p95 (ms) | Steady-State Min 2–5 p95 (ms) | Integrity Err |
|---|---|---:|---:|---|---|---:|---:|---:|
| Sustained 20u | `331fb02` | 20 | 5 min | 2,713 / 0 | 20 / 0 | 78.4 / 324.1 | 303.5–319.3 | 0 |
| Sustained 50u | `331fb02` | 50 | 5 min | 6,656 / 0 | 50 / 0 | 70.2 / 500.5 | 280.1–304.8 | 0 |
| Sustained 75u | `42aeb57` | 75 | 5 min | 4,444 / 0 | 75 / 0 | 74.7 / 826.9 | 279.8–284.7 | 0 |
| Sustained 100u | `42aeb57` | 100 | 5 min | 5,820 / 0 | 100 / 0 | 68.5 / 1,549.6 | 274.5–312.7 | 0 |

**Note on Longer Runs:** Longest executed endurance tests are **5 minutes** per stage; 15/30/60/120-minute runs were not executed within this session's time window and remain an explicit operational caveat.
