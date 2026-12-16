# CRYPTIX — Database Optimization Report

- **Authoritative Primary:** Neon Free PostgreSQL (`ap-southeast-1`, pooled runtime + direct migrations).
- **Query Reductions (`42aeb57`):**
  1. Eliminated repeated 3-table JOIN + `_count.solves` subqueries on `SessionService.validateTeamSession` via 2s bounded cache + write invalidation.
  2. Cached immutable team-specific `ChallengeVariant` + `VariantResource` metadata (`cryptix:variant:${clueId}:${teamId}`, 300s TTL).
  3. Cached `clue-id` and `variant-dl` metadata for `download-all` signed URL generation.
- **Integrity:** `0` scoring, progression, or FK violations across all `10,000+` baseline requests and all `10,264+` post-optimization sustained requests.
