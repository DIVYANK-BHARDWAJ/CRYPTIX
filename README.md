# CRYPTIX — Investigate. Decode. Conquer.

A production-grade, server-authoritative, time-based digital investigation competition platform built as a modular monolith for 250–500+ concurrent participants.

## Technology Stack

- **Monorepo**: npm workspaces (`apps/api`, `apps/web`, `packages/shared`)
- **Backend**: NestJS, TypeScript, Prisma ORM, PostgreSQL 16, Argon2id, Helmet, NestJS Throttler, Zod
- **Frontend**: React, Vite, TypeScript, Tailwind CSS, TanStack Query, React Router, Lucide React
- **Infrastructure**: Docker, Docker Compose, PostgreSQL, MinIO (S3-compatible private object storage)
- **Testing**: Jest, Supertest, Vitest (Playwright & k6 planned for later phases)

## Prerequisites

- Node.js `>= 20.0.0`
- npm `>= 10.0.0`
- Docker & Docker Compose (for local PostgreSQL and MinIO)

## Installation

```bash
npm install
```

## Environment Configuration

Copy `.env.example` to `.env` at the repository root (and optionally `apps/api/.env` if running Prisma CLI directly inside `apps/api`):

```bash
cp .env.example .env
```

Required variables validated at API startup (`apps/api/src/config/env.validation.ts`):
- `DATABASE_URL`
- `FRONTEND_URL`
- `SESSION_SECRET` (min 32 characters)
- `ANSWER_HMAC_SECRET` (min 32 characters)
- `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`

## Local Development

1. Start PostgreSQL (port `5433`) and MinIO (ports `9000`/`9001`):

```bash
docker compose up -d
```

2. Initialize the private S3 evidence bucket (`cryptix-evidence`):

```bash
npm run s3:init
```

3. Generate Prisma client, apply migrations, and seed development fixtures:

```bash
npm run db:generate
npm run db:migrate
npm run db:seed
```

4. Start both backend API (`http://localhost:3001/api/v1`) and frontend (`http://localhost:5173`):

```bash
npm run dev
```

## Administrator Provisioning

CRYPTIX uses a single unified `ADMIN` account model (no role hierarchy). Provision or manage administrator accounts via CLI:

```bash
npm run admin:create
npm run admin:reset-password
npm run admin:deactivate
```

See [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md) for full operational documentation.

Swagger/OpenAPI documentation is available in non-production environments at `http://localhost:3001/api/docs`.

## Testing & Verification

```bash
npm run typecheck
npm run lint
npm run test
npm --workspace=@cryptix/api run test:e2e
npm run build
```
