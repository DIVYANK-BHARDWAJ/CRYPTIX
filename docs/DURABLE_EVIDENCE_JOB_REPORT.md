# CRYPTIX — Durable Evidence Job & Offloading Report

- **PostgreSQL-Backed Async Endpoint:** `POST /api/v1/admin/events/:eventId/variants/generate-async` returns `202 Accepted` immediately with a `ContentGenerationJob` (`status: PENDING`), then executes bounded generation (`concurrency: 2`) while skipping already-verified teams when `!regenerate`.
- **GitHub Actions Finite Preparation Workflow:** [.github/workflows/prepare-evidence.yml](file:///c:/Users/DIVYANK%20BHARDWAJ/Desktop/Projects/CRYPTIX/CRYPTIX/.github/workflows/prepare-evidence.yml) (`workflow_dispatch`) supports `generate`, `verify`, and `readiness` using repository secrets without using local machines or paid workers.
- **Synchronous Baseline (`13` teams, `520` files):** `63.7s` generate + `27.9s` verify (`520/520` verified).
