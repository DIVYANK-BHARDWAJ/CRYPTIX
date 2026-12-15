# CRYPTIX — Content Generation & Evidence Storage Guide (V4)

## 1. Architecture Overview
CRYPTIX V4 generates deterministic, team-specific investigation variants offline from a protected seed secret (`VARIANT_SEED_SECRET` or `ANSWER_HMAC_SECRET`), event ID, team ID, and content version (`HMAC-SHA256`).

- **Generator & Independent Solver**: `puzzles/generators/cryptix_v4_pipeline.py`
- **Production Question Bank**: `apps/api/src/admin/production-question-bank.ts` (zero plaintext answers)
- **Private Storage**: MinIO/S3-compatible private bucket (`cryptix-evidence`) with opaque keys `evidence/<eventId>/<variantId>/<uuid>.<ext>` and 60-second presigned URLs.

## 2. CLI Tooling
All content commands require an explicit `--eventId=<uuid>` and refuse to mutate `LIVE`, `PAUSED`, or `FINISHED` events:

```bash
# 1. Import the 10 NEXORA Technologies scenarios & 40 field definitions
npm run content:import -- --eventId=<EVENT_UUID>

# 2. Generate deterministic team-specific variants, independently solve, and upload to MinIO
npm run content:generate -- --eventId=<EVENT_UUID>

# 3. Verify all MinIO objects, sizes, and SHA-256 checksums
npm run content:verify -- --eventId=<EVENT_UUID>

# 4. Run full event readiness validation
npm run content:readiness -- --eventId=<EVENT_UUID>
```

## 3. Scale Testing (100 Teams / 1,000 Variants / 4,000 Resources)
```bash
python puzzles/generators/cryptix_v4_pipeline.py --mode scale-test --teams 100 --out test-artifacts/v4-scale-100
```
