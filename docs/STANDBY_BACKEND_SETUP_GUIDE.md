# CRYPTIX — Standby Backend Setup & Controlled Failover Guide

## 1. Architecture
- **Primary Backend**: `https://cryptix-api.onrender.com` (`INSTANCE_ROLE=primary`, `INSTANCE_ID=cryptix-api`)
- **Standby Backend**: `https://cryptix-api-backup.onrender.com` (`INSTANCE_ROLE=standby`, `INSTANCE_ID=cryptix-api-backup`)
- **Shared Authoritative State**: Both instances connect to Neon PostgreSQL (`DATABASE_URL`), Upstash Redis (`REDIS_URL`), and Supabase S3 (`cryptix-vault`).
- **Standby Guard**: `ContentGenerationService.enqueueAsyncVariantGeneration` rejects background variant generation on `INSTANCE_ROLE=standby` with `409 Conflict` to prevent duplicate job execution.

## 2. Environment Configuration
- Local gitignored standby template: `.env.render.backup.local` (validated against `apps/api/src/config/env.validation.ts`).
- Render Free Web Service (`cryptix-api-backup`):
  - Root Directory: repository root (`.`)
  - Runtime: `Docker` (`Dockerfile`)
  - Health Check Path: `/api/v1/health/live`
  - Auto-Deploy: `Yes` (`main` branch)

## 3. Controlled Client Failover
- `apps/web/src/lib/api-client.ts` provides `getApiBaseUrl()` with an explicit allowlist:
  - `https://cryptix-api.onrender.com/api/v1` (`?api=primary`)
  - `https://cryptix-api-backup.onrender.com/api/v1` (`?api=backup`, persisted in `sessionStorage`)
- If `cryptix-api` experiences an outage, organizers direct participants to open `https://cryptix-frontend.onrender.com/?api=backup`.
