# CRYPTIX Security Architecture & Policy

## Security Principles

1. **Server-Authoritative Competition State**: All clue progression, answer verification, scoring, and timer calculations execute strictly on the backend within PostgreSQL transactions.
2. **Zero Secret Exposure**:
   - Correct answers are stored as keyed HMAC-SHA256 digests (`ClueAnswer.answerDigest`) using `ANSWER_HMAC_SECRET` (never stored in the database or source code).
   - Answer digests are never returned to participant clients.
   - Team credentials and admin passwords are hashed using Argon2id.
   - Session tokens are stored only as SHA-256 hashes (`Session.tokenHash`) and delivered via `HttpOnly`, `SameSite`, and `Secure` (in production) cookies.
3. **Secret Redaction**: Structured HTTP logs and error responses redact fields matching sensitive patterns (`password`, `credential`, `secret`, `token`, `authorization`, `cookie`, `hmac`, `answerDigest`, `submittedAnswer`). Stack traces are omitted when `NODE_ENV=production`.
4. **Input & Transport Hardening**:
   - Helmet security headers.
   - Strict CORS restricted to `FRONTEND_URL` with `credentials: true`.
   - `ValidationPipe` with `whitelist: true` and `forbidNonWhitelisted: true`.
   - Request body size limit (`1mb`).
   - NestJS Throttler rate limiting (designed to be paired with per-team/per-session throttling for shared campus Wi-Fi NATs in Phase 02).
5. **Auditability & Immutability**:
   - Privileged admin mutations are recorded in `AdminAuditLog` without storing plaintext secrets.
   - Historical competition data uses `onDelete: Restrict` foreign keys to prevent accidental deletion.

## Secret Management

- Never commit `.env` files, real credentials, or private keys.
- Rotate `SESSION_SECRET` and `ANSWER_HMAC_SECRET` between environments.
- Production deployments must inject secrets via the hosting platform's secret manager.

## Vulnerability Reporting

If you discover a security vulnerability, report it privately to the competition organizers / repository maintainers before public disclosure.
