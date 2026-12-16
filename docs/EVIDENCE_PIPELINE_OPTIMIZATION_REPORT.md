# CRYPTIX — Evidence Pipeline Optimization Report

- **Verified Live Pipeline (`42aeb57`):**
  - `1` team (`10` variants, `40` S3 files): `7.8–8.6s` generate, `4.9s` verify (`40/40` OK).
  - `5` teams (`200` S3 files): `28.7s` generate, `13.8s` verify (`200/200` OK).
  - `13` teams (`520` S3 files): `63.7s` generate, `27.9s` verify (`520/520` OK).
- **Download Optimization:**
  - Added `GET /clues/current/resources/download-all` returning all 4 team-authorized Supabase S3 signed URLs in 1 API call (`status: 200, count: 4` verified live; all 4 S3 fetches HTTP `200`).
  - Zero file bytes proxied through Render; Supabase S3 handles object egress directly (`p95 = 414.7 ms` across 52 concurrent downloads).
- **Operational Guardrail:** Generate variants in batches of `≤13` teams in Admin UI or via `npm run content:generate` locally before event start.
