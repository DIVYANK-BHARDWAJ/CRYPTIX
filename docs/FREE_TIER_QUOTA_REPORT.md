# CRYPTIX — Free-Tier Cost & Quota Report (₹0 Budget)

**Total Expenditure**: **₹0** (Zero credit/debit cards, zero Oracle Cloud, zero paid tiers)

| Service | Free-Tier Allowance | Projected 50-User Event Usage | Headroom / Operational Notes |
|---|---|---|---|
| **Render Static Site** (`cryptix-frontend`) | 100 GB bandwidth/mo, static CDN | `<200 MB` | >99% remaining |
| **Render Free Web Service** (`cryptix-api`) | 750 free instance hrs/mo, 512 MB RAM, `<1 vCPU`, 100 GB bandwidth | ~3–5 hrs active (warmed for rehearsal + 60m live) | **Keep warm** before/during event (spins down after 15m idle); single-instance `<1 vCPU` supports **50 concurrent users** cleanly, saturates at 100 simultaneous burst |
| **Neon Free** (Primary PostgreSQL) | 100 CU-hrs/mo, 1 GB storage, 5 GB egress, 10,000 pooled conns | ~3–6 CU-hrs, ~15 MB storage, `<100 MB` egress | >90% remaining; 5m idle auto-suspend (300–800ms cold wake) |
| **Supabase Free** (Recovery DB + `cryptix-vault` S3) | 500 MB DB, 1 GB Storage, 5 GB uncached + 5 GB cached egress | ~5–18 MB storage, ~18 MB egress | >98% remaining; pauses after 7d inactivity |
| **Upstash Redis Free** | 250 MB, 500,000 commands/mo, 10 GB bandwidth | `<2,000` commands/mo (`control-only` + `THROTTLE_STORAGE=memory`) | >99.5% remaining |
| **GitHub Private Repo** | Free private repo | ~60 MB | Included |
