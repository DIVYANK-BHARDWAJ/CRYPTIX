# CRYPTIX — Monitoring & Alerting Guide

## 1. Endpoints
- `GET /api/v1/health/live` (Public): Fast process liveness check (`200 OK`).
- `GET /api/v1/health/ready` (Public): Verifies PostgreSQL connectivity (`SELECT 1`) and checks that Emergency Maintenance mode is inactive (`200` or `503` for automatic load-balancer removal).
- `GET /api/v1/health/details` (Admin-only via `AdminAuthGuard`): Returns database health, Redis reachability & cache hit/miss stats, maintenance state, `Argon2LimiterService` active/queued counts, and `MetricsService` snapshots (uptime, total requests, 5xx error rate %, p50/p95/p99 latency ms, event-loop delay ms, RSS/heap MB).

## 2. Recommended Alert Thresholds
- **Error Rate**: 5xx > `0.1%` over 5 minutes
- **API Latency**: p95 > `300 ms` (normal) or > `500 ms` (submissions)
- **Database**: Connection pool / Neon CU quota at `60%` (warn), `80%` (high), `90%` (critical)
- **Readiness**: Any instance failing `/api/v1/health/ready` for > `30s`
