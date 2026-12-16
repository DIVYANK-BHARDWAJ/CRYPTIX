# CRYPTIX — Durable Evidence Pipeline Verification

- **Live Async Verification (`bbe8da2`):**
  - `POST /api/v1/admin/events/:eventId/variants/generate-async` returned `202 Accepted` with `ContentGenerationJob` `a6dee4f9-6248-4e02-980f-6c07f5d9ef0d` (`status: PENDING`).
  - Polling `GET /api/v1/admin/events/:eventId/variants/jobs` observed the **same job ID** transition `PENDING -> RUNNING -> COMPLETED` in `7.37s` (`completedVariants: 10, failedVariants: 0`).
- **GitHub Actions Workflow:** [.github/workflows/prepare-evidence.yml](file:///c:/Users/DIVYANK%20BHARDWAJ/Desktop/Projects/CRYPTIX/CRYPTIX/.github/workflows/prepare-evidence.yml) (`workflow_dispatch`, `generate | verify | readiness`) ready for finite pre-event runs using repository secrets.
