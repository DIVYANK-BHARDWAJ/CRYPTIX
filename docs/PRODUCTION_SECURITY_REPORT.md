# CRYPTIX — Production Security Report

**Audit Date**: 2026-12-16  
**Repository**: `DIVYANK-BHARDWAJ/CRYPTIX` (`PRIVATE` verified via `gh repo view`)

## 1. Authentication, Session & Transport Security
- **Two User Categories Only**: `ADMIN` (unified identical permissions) and `TEAM` (shared team gameplay; `TeamMember` accounts have identical permissions).
- **Password & Credential Hashing**: Argon2id (`$argon2id$`) via `argon2` with `MAX_CONCURRENT_ARGON2=4` concurrency bounding on Render Free.
- **Session & CSRF Controls**:
  - 256-bit cryptographic session tokens stored as HMAC-SHA256 hashes in PostgreSQL `Session`.
  - HttpOnly, `Secure`, `SameSite=None` cookies for cross-origin Render Static Site → Render API, paired with session-bound `X-CSRF-Token` header verification and strict `Origin` validation (`403` verified for unauthorized origins).
  - Session revocation verified on logout, password reset, member removal before freeze, and member deactivation.
- **Invitation Code Security**: `CRX-XXXXXXXX` generated via `crypto.randomInt` over an unambiguous 32-character alphabet; stored as HMAC-SHA256 (`inviteCodeHash @unique`) and AES-256-GCM ciphertext; redacted in logs (`secret-redaction.ts`); never exposed on leaderboards or after freeze.
- **Email Ownership Limitation**: Self-service registration does **not** perform email OTP verification (no paid email service). Duplicate `[eventId, email]` registrations are blocked per event.

## 2. Storage, Bundle & Dependency Audit
- **Private Evidence Storage**: Supabase S3 bucket `cryptix-vault` verified private (`HTTP 400` on public URL, `HTTP 403` on unauthenticated S3 GET, `HTTP 200` on 60s presigned download URL).
- **Frontend Bundle Scan**: `apps/web/dist/assets/*.js` scanned clean for `SESSION_SECRET`, `ANSWER_HMAC_SECRET`, `VARIANT_SEED_SECRET`, `S3_SECRET_ACCESS_KEY`, `private_answers`, and `argon2id`.
- **Git Hygiene**: Zero `.env*` secrets, private answer keys, organizer ZIPs, or DB dumps tracked in Git or Git history.
- **Production Dependency Audit**: `npm audit --omit=dev --audit-level=high` → **`found 0 vulnerabilities`**.
