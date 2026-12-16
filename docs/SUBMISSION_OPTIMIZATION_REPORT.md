# CRYPTIX — Submission Optimization & Critical-Path Report

- **Critical Path:** `TeamAuthGuard` (2s cached session) -> `SubmissionsController` (invalidates team session cache on commit) -> `SubmissionsService.submitAnswer` (single PostgreSQL transaction: `FOR UPDATE` team lock, HMAC verification, idempotency check, `Submission` + `Solve` insert, atomic `Team.score` + `currentClueOrder` increment).
- **Measured Simultaneous Submission Bursts (`1d07a98`):**
  - `150` independent teams simultaneously: **`150/150` OK (`0` err, `p50 = 928.3 ms`, `p95 = 2,652.5 ms`, `0` integrity errors)**
  - `200` independent teams simultaneously: **`200/200` OK (`0` err, `p50 = 2,196.8 ms`, `p95 = 5,011.9 ms`, `0` integrity errors)**
  - `250` independent teams simultaneously: **`220/250` OK (`30` err / `12%`, `p95 = 5,969.3 ms`, `0` integrity errors)** — first submission saturation boundary!
