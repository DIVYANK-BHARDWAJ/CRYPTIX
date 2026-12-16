# CRYPTIX — Submission Burst Optimization Report

- **150 Simultaneous Submissions (during 15-min `bbe8da2` run):** **`150/150` OK (`0` err, `p50 = 734.6 ms`, `p95 = 2,412.1 ms`, `max = 2,645.1 ms`, `0` integrity errors)**.
- **200 Simultaneous Submissions (`1d07a98`):** **`200/200` OK (`0` err, `p50 = 2,196.8 ms`, `p95 = 5,011.9 ms`, `0` integrity errors)**.
- **250 Simultaneous Submissions (`1d07a98`):** **`220/250` OK (`30` errors / `12%`, `p95 = 5,969.3 ms`, `0` integrity errors)**.
- **Safety:** All score increments, `Solve` inserts, and `currentClueOrder` advances remain strictly inside a single `FOR UPDATE` PostgreSQL transaction; `requestId` idempotency prevents duplicate scoring on retries.
