# CRYPTIX — Authentication Throughput Report

- **Argon2id Security Preserved:** `m=65536, t=3, p=4`, `MAX_CONCURRENT_ARGON2=4`, `maxQueue=200`.
- **Measured Simultaneous Login Capacity:** `10/10` OK per 25s window (`p95 = 15,129 ms`); `14/20` OK at 20 users (`6` timeouts).
- **Group Authentication Timing (~0.65 logins/s):** `50` devices `~77s` | `100` devices `~2.5 min` | `150` devices `~3.8 min` | `200` devices `~5.1 min`.
- **Recommendation:** Stagger lobby logins over 5–10 minutes prior to competition start; keep `team` registration open early.
