# CRYPTIX — Final Code Freeze Declaration

- **Repository**: `DIVYANK-BHARDWAJ/CRYPTIX`
- **Branch**: `main`
- **Freeze Baseline Commit**: `fc155f1` (plus final documentation commit)
- **Frozen Components**:
  - Backend (`apps/api`, NestJS + Prisma ORM + PostgreSQL 18.7 on Neon)
  - Frontend (`apps/web`, React 19 + Vite 6 + Obsidian Gold UI)
  - Shared Contracts (`packages/shared`)
  - V4 Evidence Pipeline (`puzzles/generators/cryptix_v4_pipeline.py`)
  - Automated Backup Workflow (`.github/workflows/db-backup.yml`)
- **Rule**: No new features, schema changes, or dependency upgrades are permitted before the competition. Only critical production bugfixes may be applied via hotfix.
