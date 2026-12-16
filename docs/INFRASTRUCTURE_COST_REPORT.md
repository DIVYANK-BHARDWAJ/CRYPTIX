# CRYPTIX — Card-Free Zero-Cost Cloud Infrastructure & Quota Report (₹0 Budget)

**Verified Against Official Provider Documentation · Maximum Expenditure: ₹0 · Credit/Debit Card Required: None**

## 1. Selected 100% Card-Free ₹0 Cloud Stack

| Layer | Provider & Plan | Monthly Cost | Key Free Allowances | Expected Event Usage | Card / Overage / Operational Notes |
|---|---|---|---|---|---|
| **Frontend** | **Cloudflare Pages Free** | **₹0** | Unlimited static bandwidth & requests; 500 builds/mo; 20,000 files; institutional/commercial use allowed | ~50 MB static assets + 5–10 builds | No card required; SPA fallback via `public/_redirects` |
| **Backend Compute (Primary)** | **Railway Free** *(or **Render Free** fallback)* | **₹0** | Railway Free: 1 vCPU, 0.5 GB (500 MB) RAM, $5 trial / $1/mo free credit<br>Render Free: 512 MB RAM, `<1 vCPU`, 750 hrs/mo | 1x NestJS API container (`--max-old-space-size=384`) | No card required; single-instance free compute sleeps on idle (keep warm via `/api/v1/health/live` during event); **must be load-tested in cloud before claiming 500-user capacity** |
| **Primary Database** | **Neon PostgreSQL Free** | **₹0** | 100 CU-hrs/mo, up to 2 CU (2 vCPU / 8 GB RAM), 1 GB storage, 10,000 pooled conns, 5 GB egress | ~8–12 CU-hrs (cloud tests + 60m live), ~60 MB storage, ~0.5 GB egress | No card required; auto-suspends after 5m idle (300–800ms cold start); hard-stops if 100 CU-hrs exceeded (no auto-charge) |
| **Recovery DB & Private Evidence Storage** | **Supabase Free** | **₹0** | 500 MB PostgreSQL DB + 1 GB File Storage + 5 GB uncached egress + 5 GB cached egress; S3-compatible endpoint | ~36–180 MB private evidence objects + recovery `pg_dump` target | No card required; auto-pauses after 7d inactivity; S3 path-style compatible with `S3StorageService` |
| **Shared Control Cache** | **Upstash Redis Free** | **₹0** | 250 MB storage, 500,000 commands/mo, 10 GB bandwidth/mo | `<1,000` commands/mo with `REDIS_CACHE_MODE=control-only` + `THROTTLE_STORAGE=memory` | No card required; `control-only` mode reserves Upstash for emergency maintenance state so 500-user read caching & throttling never exhaust the 500K/mo cap |

## 2. Rejected / Excluded Options
- **Oracle Cloud Always Free**: Excluded per mandatory no-card, no-Oracle Cloud constraint.
- **Cloudflare R2**: Excluded where card verification is required for R2 activation; replaced by **Supabase Storage Free** (S3-compatible, no card required).
- **Vercel Hobby**: Prohibited for institutional/non-personal events under Vercel Hobby terms. Replaced by **Cloudflare Pages Free**.
- **Neon Launch / Render Paid / Railway Pro / Upstash Pay-As-You-Go**: Excluded under strict ₹0 budget constraint.

## 3. Cloud Capacity & Honest Verification Status
- Local verification passed (`62/62` tests, `0` high/critical production npm advisories, local 500-user burst test prior to UI polish).
- **Cloud 500-user capacity is NOT yet verified**: 512 MB RAM / single-instance free compute on Railway Free / Render Free must be measured under progressive 100 -> 250 -> 500 user cloud load tests after provisioning.
