# CRYPTIX — Production Resource Profile (`1d07a98`)

Measured directly from Render Free Web Service via `GET /api/v1/admin/system/metrics`:

| Stage | RSS (MB) | Heap Used (MB) | Heap Total (MB) | Event-Loop p50 / p95 / Max (ms) | Session Cache Hits / Misses |
|---|---:|---:|---:|---|---:|
| **150 devices (3-min)** | 135.4 MB | 41.4 MB | 46.8 MB | 20.12 / 20.53 / 600.83 | 313 / 2,244 |
| **200 devices (3-min)** | 141.6 MB | 40.1 MB | 49.6 MB | 20.12 / 20.59 / 603.98 | 668 / 5,196 |
| **250 devices (3-min)** | 133.6 MB | 34.4 MB | 42.8 MB | 20.12 / 20.58 / 603.98 | 1,070 / 8,884 |
| **150 devices (15-min)** | 135.2 MB | 39.2 MB | 46.3 MB | 20.12 / 20.58 / 704.12 | 1,377 / 17,717 |

- Memory remained completely flat (~26–28% of 512 MB) across 42+ minutes of cumulative uptime (`uptimeSeconds = 2552`), with zero memory leaks or OOM restarts.
