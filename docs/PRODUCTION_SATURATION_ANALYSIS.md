# CRYPTIX — Production Saturation & Bottleneck Analysis

**Commit Verified:** `331fb0275a921d30729f0f2f18f3d40eb6c017cf`

---

## 1. Investigation of Previous 100-User Scoring Discrepancies

The historical 100-user benchmark reported **"two incorrect scores"**. Inspection of `scripts/cloud-load-test.ts` (lines 207–209) and reconciliation against PostgreSQL during our new 90-user (`89/90` solved) and 100-user (`98/100` solved) tests confirms the exact root cause:

1. `scripts/cloud-load-test.ts` checked `prisma.team.count({ where: { eventId, score: { not: 100 } } })`.
2. When an HTTP submission failed or timed out (`AbortSignal.timeout(15000)`), that team's transaction never executed, leaving its score legitimately at **`0`** (`0` solves).
3. Across every stage (`1` to `100` users, `20u` 3× repeats, `50u` collaborative splits, and both `5-min` sustained runs), **`Team.score === SolveCount × 100` held for 100% of teams (`0` integrity violations)**.

---

## 2. Ranked Bottleneck Analysis (Measured Evidence)

### Rank 1 (Primary): Render Free CPU & Single-Instance Throughput Ceiling (~22–25 req/s)
- Throughput plateaus at **20.1–25.7 req/s** from `10` through `100` concurrent users.
- Beyond `20` simultaneous users in a tight burst, request queuing pushes read `p95` from `1,295 ms` (`20u`) to `1,703 ms` (`25u`), `3,601 ms` (`50u`), and `8,500 ms` (`100u`).
- Render Free shared CPU also exhibits burst-to-burst variance: `50u` burst passed with `0` errors in `ladder_50` (`readP95 = 3,601 ms`) but saw `4/350` errors (`1.14%`, `readP95 = 13,101 ms`) during `collab_50u_50t`.

### Rank 2 (Critical Event-Day Bottleneck): Argon2id Hashing on 0.1 Shared vCPU
- `POST /auth/team/login` (`MAX_CONCURRENT_ARGON2=4`) takes ~1.3–1.5s of CPU time per Argon2id hash:
  - **5 simultaneous logins:** `5/5` OK, `p95 = 7,600 ms`
  - **10 simultaneous logins:** `10/10` OK, `p95 = 15,129 ms`
  - **20 simultaneous logins:** `14/20` OK, `6` timed out at `25,000 ms`
  - **50 simultaneous logins:** `6/50` OK, `44` timed out at `25,000 ms`
- `POST /registration/create-team` hashes credentials and executes transactional team/member creation:
  - **5 simultaneous registrations (+2 over cap):** `5/5` OK, `2` rejected by cap, `0` errors, `p95 = 22,087 ms`
  - **10 simultaneous registrations (+2 over cap):** `6/12` OK, `6` timed out at `25,000 ms`

### Rank 3: Synchronous Evidence Generation HTTP Timeout Ceiling (~13–15 Teams/Call)
- Generating `10` variants (`40` S3 files) per team via `POST /admin/events/:id/variants/generate`:
  - `1` team: `8.58 s` (`40/40` verified in `4.92 s`)
  - `5` teams: `28.72 s` (`200/200` verified in `13.78 s`)
  - `13` teams: `63.69 s` (`520/520` verified in `27.94 s`)
- At ~4.9s/team, `>18` teams in a single synchronous HTTP call risks hitting Render/proxy 100s HTTP timeouts.

### Rank 4: Cold-Start / Free-Tier Sleep
- Render Free spins down after 15 minutes of inactivity. Cold start + Neon wake-up adds ~30–60s on the first request if not kept warm prior to event start.

---

## 3. Provider Telemetry & Availability

| Provider | Observed Metrics | Unavailable Metrics |
|---|---|---|
| **Render Free Web Service** | Health latency `~6 ms` DB, `0` OOM crashes observed | Live container CPU %, RSS heap %, event-loop lag (no Render metrics API in CLI) |
| **Neon Free PostgreSQL** | `6 ms` readiness latency, `0` lock/FK/integrity errors | Live pool saturation %, compute-unit time-series |
| **Supabase Free S3** | `52/52` concurrent downloads OK (`298,090` bytes, `p95 = 414.7 ms`), `520/520` checksums verified | Monthly egress counter via S3 API |
| **Upstash Free Redis** | `control-only` caching active; sustained `50u` read `p50 = 70.2 ms` | Live command-per-second time-series |
