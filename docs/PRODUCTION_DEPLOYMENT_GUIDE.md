# CRYPTIX — Production Deployment Guide

## 1. Architecture
- **Frontend**: Static React/Vite bundle (`apps/web/Dockerfile` or Vercel CDN) with route-level code splitting (`353.15 kB` main chunk, `107.68 kB` gzip).
- **Backend**: 2+ stateless NestJS 12 containers (`apps/api/Dockerfile`, non-root `node` user) behind HTTPS load balancer (`deploy/nginx-lb.conf` reference).
- **Database**: Authoritative PostgreSQL 16 (Neon Launch pooled `DATABASE_URL` + direct `DIRECT_DATABASE_URL` for controlled migrations).
- **Shared Cache**: Redis (`REDIS_URL`) for `event:status`, emergency maintenance state, and stampede-protected reads.
- **Storage**: Private S3-compatible bucket (Cloudflare R2 / MinIO) with 60s presigned downloads.

## 2. Controlled Deployment Sequence
1. Provision approved infrastructure and configure secrets (`SESSION_SECRET`, `ANSWER_HMAC_SECRET`, `VARIANT_SEED_SECRET`, `DATABASE_URL`, `DIRECT_DATABASE_URL`, `REDIS_URL`, `S3_*`).
2. Run controlled migration job once (never from every replica):
   `DATABASE_URL=$DIRECT_DATABASE_URL npx --workspace=@cryptix/api prisma migrate deploy`
3. Start backend replicas (`api-1`, `api-2`) and verify `GET /api/v1/health/ready` returns `200`.
4. Deploy static frontend to CDN.
5. Import V4 question bank, generate deterministic team variants, verify MinIO/R2 checksums, and run `npm run content:readiness -- --eventId=<UUID>`.
6. Execute staging rehearsal & obtain organizer sign-off before opening `/play/login`.
