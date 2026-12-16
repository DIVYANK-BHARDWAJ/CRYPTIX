# CRYPTIX — Authentication Optimization Report

- **Password Hashing Preserved:** Argon2id (`m=65536, t=3, p=4`, `MAX_CONCURRENT_ARGON2=4`, `maxQueue=200`) was NOT weakened.
- **Session Validation Optimized:** Added bounded 2,000 ms in-memory cache in `apps/api/src/auth/session.service.ts` (`max 2,000` entries) with explicit invalidation on `submitAnswer`, `revokeByRawToken`, and `revokeMemberSessions`. Verified via `apps/api/src/auth/session-cache.spec.ts` (`3` DB queries reduced to `1` on cache hits, immediate eviction on invalidate/revoke).
- **Measured Login Capacity:** `10/10` simultaneous Argon2id logins succeed within 25s (`p95 = 15,129 ms`); `14/20` at `20` simultaneous logins. Staggered pre-start login over 5–10 minutes is required for 50–100 devices.
