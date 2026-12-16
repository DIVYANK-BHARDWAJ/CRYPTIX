# CRYPTIX — Final Production Capacity Certification (`bbe8da2`)

| Metric | Certified Result |
|---|---|
| **Requests / device / min (steady-state)** | **~5 req/min** (`GET /api/v1/clues/state`) |
| **Max verified 15-min sustained concurrent devices (0% errors)** | **150** (`11,179/11,179` reads, `150/150` subs, `readP95 = 559.2 ms`, `0` integrity errors) |
| **Max verified 3-min screening concurrent devices (0% errors)** | **200** (`3,087/3,087` reads, `200/200` subs, `0` integrity errors) |
| **Max simultaneous submission capacity** | **200** (`200/200` OK, `0` errors); `250` fails `30/250` (`0` integrity errors) |
| **Max simultaneous login capacity (25s window)** | **10** (Argon2id CPU ceiling on Render Free `0.1` vCPU) |
| **Recommended operating capacity (with safety headroom)** | **100 devices** (staggered pre-start logins, pre-generated variants) |
| **60-min & 120-min endurance tests** | **Not executed** (longest run: 15 min at 150 devices) |
| **50-participant competition (13–25 / 50 devices)** | **GO** |
| **100-device & 150-device readiness** | **CONDITIONAL GO** (15-min verified at 150 devices; staggered logins required) |
| **200-device readiness** | **CONDITIONAL GO (3-min only)** |
| **250-device & 500-device readiness** | **NO-GO** on ₹0 Render Free single-instance `0.1` vCPU |
