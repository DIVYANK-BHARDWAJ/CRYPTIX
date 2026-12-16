# CRYPTIX — 50-Participant Competition Readiness Report

**Event Profile:** 50 registered participants, 1–4 members per team, 1 physical gameplay device per team (`13–25` expected active devices; `50` worst-case independent devices), 10 sequential challenges, 40 S3 resources per team, 60-minute duration.

---

## 1. Readiness Assessment by Scenario

### A. Expected Case: 50 Participants across 13–25 Devices
- **Collaborative Benchmark (`50u / 25t` and `50u / 13t`):**
  - `50u / 25t`: `350/350` OK (`0%` err, `0` integrity errors, `readP95 = 3,601 ms`, `subP95 = 3,704 ms`)
  - `50u / 13t`: `350/350` OK (`0%` err, `0` integrity errors, `readP95 = 3,294 ms`, `subP95 = 3,205 ms`)
- **Sustained Gameplay (`20` active devices, 5 min):**
  - `2,713/2,713` reads OK (`readP95 = 324.1 ms`, `subP95 = 1,212.6 ms`, `0` errors, `0` integrity errors).
- **Evidence Downloads (`13` teams × `4` files simultaneously):**
  - `52/52` OK (`0` errors), API sign `p95 = 977.2 ms`, S3 download `p95 = 414.7 ms`.
- **Verdict:** **READY (GO)** with staggered pre-start logins.

### B. Worst Case: 50 Participants on 50 Independent Devices
- **Sustained Gameplay (`50` active devices, 5 min):**
  - `6,656/6,656` reads OK (`0` errors, `read p50 = 70.2 ms`, `read p95 = 500.5 ms`, `0` integrity errors).
  - Minutes 2–5 stabilized at `280–305 ms` read `p95`.
- **Burst Risk:** Simultaneous 50-device request waves push `readP95` to `3,601–13,101 ms` (and saw `1.14%` transient error in one 50u burst). Simultaneous logins (`>10` in one 25s window) will time out due to Argon2id CPU saturation.
- **Verdict:** **CONDITIONAL GO** — requires staggered login/registration and pre-generated evidence before Round 1 starts.

### C. Original 500-User Scalability Target
- **Status:** **NOT SUPPORTED on ₹0 Render Free (`0.1` shared vCPU, ~25 req/s ceiling).**
- The architecture (stateless NestJS + Neon pooled DB + Upstash Redis + Supabase S3) supports horizontal scaling, but Render Free single-instance CPU saturates at ~25 req/s (burst) / ~50 sustained polling users.

---

## 2. Mandatory Organizer Operational Protocol (Zero-Cost Event Day)

1. **Open registration early** (e.g. 24h or 2h before event) so registrations do not collide in a 5-second burst.
2. **Generate variants before starting** (`npm run content:generate` locally against `.env.render.local`, or in batches of `≤13` teams in Admin UI) — never run variant generation during live gameplay.
3. **Warm Render Free 10 minutes before start** (`GET /health/ready`) and have teams log into the **Waiting Lobby** across a 5–10 minute staggered window (`≤10` concurrent logins at a time).
4. **Enforce 1 device per team physically** (keeping active devices at `13–25` keeps sustained API `p95` around `~324 ms`).
