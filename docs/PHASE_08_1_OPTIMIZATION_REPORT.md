# CRYPTIX — Phase 08.1 Optimization Report

**Starting Commit:** `42aeb57` (docs `85a76c3`) | **Deployed Commit:** `1d07a98` | **Cost:** `₹0`

## 1. Optimizations Implemented
1. **Consolidated Gameplay State & Revision Sync (`GET /api/v1/clues/state`):**
   - Replaced 3 separate active-gameplay polling hooks (`/clues/current`, `/teams/me/progress`, `/event/status(true)`) with **1 single `useGameplayState` poll every 12s (jittered)** = **`5` req/min/device** (down from `~13` in Phase 08 and `~30` in baseline — **-83% vs baseline**, **-62% vs Phase 08**).
   - `InvestigationWorkspacePage` only refetches `/clues/current`, `/teams/me/progress`, and `/teams/me/notebook` when `state`, `eventRevision`, or `teamRevision` changes (or on explicit `submitAnswer`).
2. **Runtime Resource Instrumentation (`GET /api/v1/admin/system/metrics`):**
   - Exposes `process.memoryUsage()`, `process.cpuUsage()`, `monitorEventLoopDelay` (`p50`, `p95`, `max`), `Argon2LimiterService.getStats()`, and `SessionService.getCacheStats()` behind `AdminAuthGuard`.
3. **Durable Async Evidence Preparation + GitHub Actions Offload:**
   - Added `POST /api/v1/admin/events/:eventId/variants/generate-async` (`202 Accepted`) backed by `ContentGenerationJob` in PostgreSQL.
   - Added `.github/workflows/prepare-evidence.yml` (`workflow_dispatch` finite preparation job).

## 2. Measured Impact (`1d07a98` on Render Free)
- **150 devices (3-min):** `2,399/2,399` reads OK (`0` err), `150/150` subs OK, steady-state `readP95 = 373.8–378.3 ms`, `RSS = 135.4 MB`.
- **200 devices (3-min):** `3,087/3,087` reads OK (`0` err), `200/200` subs OK, steady-state `readP95 = 336.2–355.0 ms`, `RSS = 141.6 MB`.
- **250 devices (3-min):** `3,813/3,813` reads OK (`0` err, steady-state `429.2–519.4 ms`), `220/250` subs OK (`30` sub errors on synchronized 250-team burst, `0` integrity errors).
- **150 devices (15-min sustained):** `8,940/9,240` reads OK (`300` read errors / `3.25%` from two ~150-connection network/ingress stalls with `max = 146.9s`), `150/150` subs OK (`0` err, `0` integrity errors), `uptimeSeconds = 2552` (zero crashes).
