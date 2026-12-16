# CRYPTIX — Authentication Capacity Report (Phase 08.1)

- **Argon2id Parameters:** Preserved (`m=65536, t=3, p=4`, `MAX_CONCURRENT_ARGON2=4`, `maxQueue=200`).
- **Measured Simultaneous Login Capacity (Render Free `0.1` vCPU):**
  - `5` concurrent logins: `5/5` OK (`p95 = 7,600 ms`)
  - `10` concurrent logins: `10/10` OK (`p95 = 15,129 ms`)
  - `20` concurrent logins: `14/20` OK (`6` timed out at `25,000 ms`)
  - `50` concurrent logins: `6/50` OK (`44` timed out at `25,000 ms`)
- **Estimated Complete-Group Staggered Login Time (~0.65 logins/s):**
  - `25` devices: `~38s` | `50` devices: `~77s` | `100` devices: `~2.5 min` | `150` devices: `~3.8 min`
- **Session Cache Telemetry (15-min 150-device run):** `entries = 750` (max `2,000`), `ttlMs = 2,000`, `hits = 1,377`, `misses = 17,717` (hit rate increases during multi-request bursts like mount/submission).
