# CRYPTIX — Final Production Deployment Report

**Date**: 2026-12-16  
**Target Competition**: CRYPTIX — *The Founder's Crisis* (NEXORA Technologies)  
**Expected Actual Event Size**: 50 participants (max 4 members/team, 1 physical gameplay device/team)  
**Architectural Capacity**: 500 participants / 500 teams  

## 1. Deployed Production Infrastructure (₹0 / Card-Free)

| Component | Provider | Endpoint / Configuration | Status |
|---|---|---|---|
| **Frontend** | Render Static Site | `https://cryptix-frontend.onrender.com` (SPA rewrite `/* -> /index.html`) | **Verified (11/11 routes HTTP 200)** |
| **Backend API** | Render Free Web Service | `https://cryptix-api.onrender.com/api/v1` (512 MB RAM, `<1 vCPU`, `--max-old-space-size=384`) | **Live (`/health/live`, `/health/ready` 200)** |
| **Primary Database** | Neon PostgreSQL Free (PG 18.7) | Pooled runtime (`-pooler`) + Direct migrations (`ap-southeast-1`) | **6/6 migrations applied, DB up** |
| **Recovery Database** | Supabase PostgreSQL Free | `ap-southeast-1` (`RECOVERY_DATABASE_URL`) | **6/6 migrations + pg_dump parity verified** |
| **Private Evidence Storage** | Supabase Storage S3 | Private bucket `cryptix-vault` (`ap-southeast-1`, path-style) | **40/40 local S3 verify passed** |
| **Shared Control Cache** | Upstash Redis Free | TLS `rediss://`, `REDIS_CACHE_MODE=control-only`, `THROTTLE_STORAGE=memory` | **PING/SET/GET/DEL verified** |
| **Source Repository** | GitHub (Private) | `DIVYANK-BHARDWAJ/CRYPTIX` (`main`) | **Private verified** |

## 2. Production Initialization Status
- **Administrator Account**: Provisioned via `npm run admin:create` against Neon (`adminCount=1`, Argon2id `$argon2id$` verified).
- **Production Event**: `CRYPTIX — The Founders Crisis` (`f63ced87-8897-4693-b6ca-31623a22f8fd`) initialized in `DRAFT`, `registrationStatus=CLOSED`, 60 min (`3600s`), `expectedClueCount=10`, `minTeamSize=1`, `maxTeamSize=4`, `maxRegisteredTeams=500`, `maxTotalParticipants=500`.
- **Question Bank**: All 10 V4 NEXORA Technologies cases and 40 `ChallengeAnswerField` schemas imported (`IMPORT_PRODUCTION_BANK`).
- **Evidence Generation**: `apps/api/Dockerfile` updated to include `python3` + `pymupdf`/`pillow`/`reportlab` + `puzzles/generators` so **"Generate Team Variants"** works in the Admin UI as well as via offline `npm run content:generate`.

## 3. Remaining Pre-Event Items
1. Re-verify Render's `S3_*` environment variables (`S3_BUCKET=cryptix-vault`) so `POST /admin/events/:id/variants/verify` on Render matches the `40/40` local S3 verification.
2. Keep Render Free warm before/during the live 60-minute event (or ping `/api/v1/health/live` every 10 minutes during the window) to prevent 15-minute idle spin-down.
3. Open registration only when organizers are ready (`Admin -> Teams -> Open Registration`).
