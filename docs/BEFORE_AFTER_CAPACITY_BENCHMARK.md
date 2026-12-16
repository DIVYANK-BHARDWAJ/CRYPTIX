# CRYPTIX — Before-versus-After Capacity Benchmark (`331fb02` vs `42aeb57`)

| Metric | Baseline (`331fb02`) | Phase 08 (`42aeb57`) | Change |
|---|---:|---:|---|
| **Max Tested Concurrent Devices (Burst)** | 100 (`0.43%` err) | 100 (`3.57%` err) | Same burst ceiling (~90–100u) |
| **Max Tier A Capacity (Sustained Steady-State Reads)** | Not reached | **75–100 devices** (Min 2–5 `readP95 = 274.5–312.7 ms`) | Unlocked via `-57%` polling |
| **Max Tier B Burst Capacity** | 20 (`readP95 = 1295.1 ms`) | 20 (`readP95 = 1239.0 ms`) | `-4.3%` p95 |
| **Max Sustainable Capacity (5-min, 0% err)** | 50 devices (`readP95 = 500.5 ms`) | **100 devices** (`readP95 = 1549.6 ms`, steady `274–313 ms`) | **2.0× sustained devices** |
| **Max Recommended Operational Capacity** | 25 devices | **50–75 devices** (staggered login) | **2×–3×** |
| **Requests / User / Minute (Steady-State)** | ~30 req/min | **~13 req/min** | **-57%** |
| **50u Burst Read p50 / p95 (ms)** | 1236.1 / 3601.1 | **691.4 / 3208.1** | **-44% p50** / -11% p95 |
| **80u Burst Read p50 / p95 (ms)** | 2834.8 / 4729.9 | **1606.8 / 5297.9** | **-43% p50** |
| **Max Burst Throughput (RPS)** | 25.70 req/s | **27.32 req/s** | +6.3% |
| **Evidence Signed URL Calls / Clue** | 4 HTTP calls | **1 HTTP call** (`/download-all`) | **-75%** |
| **Scoring Integrity Violations** | 0 | **0** | 100% preserved |
| **Infrastructure Expenditure** | ₹0 | **₹0** | ₹0 locked |
