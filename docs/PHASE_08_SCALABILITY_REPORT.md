# CRYPTIX — Phase 08 Scalability Report

**Baseline Commit:** `331fb02` | **Optimized Commit:** `42aeb57` | **Total Cost:** `₹0`

## 1. Key Outcome
By combining **adaptive frontend polling** (-57% polling RPS), **bounded 2s session caching with explicit write/revoke invalidation**, **cached team-specific `ChallengeVariant` metadata**, and a **batch signed-URL endpoint** (`/clues/current/resources/download-all`):
- **Sustained realistic gameplay capacity doubled from `50` devices to `75–100` concurrent independent devices** with **zero errors (`0%`)** and **zero scoring integrity violations (`0`)**:
  - **75 concurrent devices (5 min):** `4,444/4,444` reads OK (`readP95 = 826.9 ms` overall; **`279.8–284.7 ms`** steady-state minutes 2–5), `75/75` submissions OK.
  - **100 concurrent devices (5 min):** `5,820/5,820` reads OK (`readP95 = 1,549.6 ms` overall; **`274.5–312.7 ms`** steady-state minutes 2–5), `100/100` submissions OK.
- **Burst median (`p50`) read latency improved by 21%–61%** across `5–80` users (`50u`: `1236.1 ms → 691.4 ms`; `80u`: `2834.8 ms → 1606.8 ms`).
- **Hard Infrastructure Ceiling Confirmed:** Render Free's `0.1` shared vCPU still caps raw burst throughput at **~25–27 req/s** and Argon2id logins at **~10 simultaneous logins per 25s**. Therefore, **250 and 500 simultaneous devices are NOT supported on a single ₹0 Render Free instance**.
