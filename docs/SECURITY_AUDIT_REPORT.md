# CRYPTIX — Security Audit & Remediation Report

## 1. Production Dependency Audit (`npm audit --omit=dev --audit-level=high`)
- **Before Remediation (Phase 05)**: 16 vulnerabilities (10 high, 6 moderate) across NestJS 10 transitive packages (`express`, `body-parser`, `multer`, `path-to-regexp`, `qs`, `js-yaml`, `lodash`, `file-type`, `csv-parse`) and `zod@3.24.2`.
- **Remediation Applied**:
  - Upgraded `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express` → `12.7.0`
  - Upgraded `@nestjs/config` → `12.1.1`, `@nestjs/swagger` → `12.1.3`, `@nestjs/throttler` → `6.8.0`
  - Upgraded `zod` → `4.6.7` (both `@cryptix/api` and `@cryptix/web`)
  - Upgraded `csv-parse` → `7.0.3`
- **Post-Remediation Result**: `npm audit --omit=dev --audit-level=high` → **`found 0 vulnerabilities`** (exit code `0`).

## 2. Application Security Controls Verified
- `HttpOnly` cookies (`cryptix_team_session`, `cryptix_admin_session`), session-bound CSRF (`cryptix_team_csrf`, `cryptix_admin_csrf`), strict `Origin` validation, Helmet headers, `1mb` JSON payload limit.
- Argon2id credential verification bounded by `Argon2LimiterService` (`MAX_CONCURRENT_ARGON2=8`, max queue `200`) to prevent OOM during login bursts.
- Private S3/MinIO bucket (403 on unauthenticated GET), 60s AWS SigV4 presigned URLs, magic-byte signature validation, macro-free XLSX validation, and domain-separated `HMAC-SHA256` answer digests.
