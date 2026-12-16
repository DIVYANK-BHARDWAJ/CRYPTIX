# CRYPTIX — Final Capacity Certification (`1d07a98`)

| Capacity Metric | Measured Result | Classification / Notes |
|---|---|---|
| **Requests / device / min (steady-state)** | **~5 req/min** | Down from `~30` (`331fb02`) and `~13` (`42aeb57`) |
| **Max verified cleanly passing concurrent devices (3-min)** | **200** | `3,087/3,087` reads, `200/200` subs, `0` err, steady `readP95 = 336–355 ms` |
| **Max verified 5-min sustained devices (0% errors)** | **100** | `5,820/5,820` reads, `100/100` subs, `0` err, steady `readP95 = 274–313 ms` |
| **15-min sustained screening (150 devices)** | **150** (with `3.25%` transient read errors) | `150/150` subs OK, `0` integrity errors, `RSS = 135.2 MB` |
| **First submission saturation level** | **250** | `220/250` subs OK (`30` errors), `3,813/3,813` reads OK, `0` integrity errors |
| **Max simultaneous logins (25s window)** | **10** | Argon2id CPU limit on Render Free `0.1` vCPU |
| **Recommended operational devices (with headroom)** | **50–100 devices** | Staggered pre-start logins + pre-generated variants |
| **50-participant competition (13–25 / 50 devices)** | **GO / CONDITIONAL GO** | Huge headroom at `5 req/min/device` |
| **150-device readiness** | **CONDITIONAL GO** | Passes 3-min `0%` err; 15-min saw `3.25%` transient stalls |
| **250-device & 500-device readiness** | **NO-GO** | Exceeds Render Free `0.1` vCPU submission capacity at `250` |
