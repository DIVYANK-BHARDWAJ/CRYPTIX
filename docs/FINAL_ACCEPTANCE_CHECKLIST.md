# CRYPTIX — Final Acceptance Checklist

| Check | Status | Notes |
|---|---|---|
| Frontend deployed & SPA rewrite active (`https://cryptix-frontend.onrender.com`) | **PASS** | 11/11 routes HTTP 200 |
| Backend deployed (`https://cryptix-api.onrender.com`) | **PASS** | `/health/live`, `/health/ready` 200 |
| Cross-origin browser cookies + `X-CSRF-Token` + refresh persistence | **PASS** | Verified in headless Chromium (desktop + mobile) |
| Neon PostgreSQL 6/6 migrations & production admin provisioned | **PASS** | `adminCount=1`, Argon2id verified |
| Production `DRAFT` event & 10-case V4 question bank imported | **PASS** | `f63ced87-8897-4693-b6ca-31623a22f8fd` |
| Supabase `cryptix-vault` private S3 upload, SHA-256, signed URL, public denial | **PASS (Local)** | `40/40` local S3 verify passed; **Render `S3_*` env verification pending re-check** |
| Neon PG 18.7 backup -> AES-256-GCM -> Supabase recovery restore | **PASS** | `exactParity: true` (`35.1s` dump / `30.6s` restore) |
| Upstash Redis TLS `PING` / `SET` / `GET` / `DEL` (`control-only`) | **PASS** | Verified |
| Local Regression Suite (`unit + integration + Playwright`) | **PASS** | Verified (`35` unit + `26` integration + `4` Playwright; re-verifying after final Dockerfile/UI tweak) |
| Production dependency audit (`npm audit --omit=dev --audit-level=high`) | **PASS** | `0 vulnerabilities` |
| Cloud Load Test: **10, 25, 50 concurrent users** | **PASS** | `0` errors, `0` wrong scores at 10, 25, 50 |
| Cloud Load Test: **100+ concurrent users** on Render Free | **FAIL** | Saturated `<1 vCPU` Render Free (`readErr=163` at 100 users) |
| Cloud Endurance Test: **50 users (3-min run)** | **PASS (Partial)** | `2,848/2,850` OK (`0.07%` err); full **120-min** soak not executed |
