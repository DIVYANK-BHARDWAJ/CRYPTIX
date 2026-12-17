# CRYPTIX Developer Guide

## Development prerequisites

Install Node.js 20+, npm 10+, Git, Docker with Compose, and Python 3 for evidence generation. Use an isolated development database and private object storage; never connect development fixtures to a live event.

## Bootstrap

```bash
git clone https://github.com/DIVYANK-BHARDWAJ/CRYPTIX.git
cd CRYPTIX
npm ci
cp .env.example .env
docker compose up -d
npm run s3:init
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

On PowerShell use `Copy-Item .env.example .env`. Prisma CLI may require environment configuration in apps/api as described in the README. Generate separate random secrets for each environment. Local PostgreSQL listens on 5433, MinIO on 9000/9001, API on 3001 and frontend on 5173. Do not expose these development services publicly.

## Workspace boundaries

| Workspace | Responsibility |
|---|---|
| apps/api | NestJS business logic, authorization, transactions and persistence |
| apps/web | React participant and organizer experiences |
| packages/shared | Shared TypeScript contracts |
| puzzles | Offline evidence generation and verification |
| scripts | Operational and benchmark tooling |
| tests | Browser and load scenarios |

Keep authorization and scoring decisions on the server. Shared types describe contracts, not permission grants. Validate input at trust boundaries.

## Configuration

Use .env.example and apps/api/src/config/env.validation.ts as the source of truth. Configure DATABASE_URL, FRONTEND_URL, SESSION_SECRET, ANSWER_HMAC_SECRET and S3 settings. Optional Redis, direct database URL, variant seed, cookie, throttle and instance settings depend on topology. Keep secrets out of VITE-prefixed variables. Use distinct secrets, least-privilege credentials and private buckets. Rotating answer or variant secrets requires a coordinated content migration; never rotate blindly during an event.

## Event preparation

Provision an administrator with npm run admin:create. Create a draft event in the command center. Use explicit event IDs for content operations:

```bash
npm run content:import -- --eventId=<EVENT_UUID>
npm run content:generate -- --eventId=<EVENT_UUID>
npm run content:verify -- --eventId=<EVENT_UUID>
npm run content:readiness -- --eventId=<EVENT_UUID>
```

Use synthetic teams and evidence for testing. Verify object checksums, registration state and readiness before starting. See [Content generation](CONTENT_GENERATION_GUIDE.md) and [Question release](ADMIN_QUESTION_RELEASE_SPEC.md).

## Verification

```bash
npm run typecheck
npm run lint
npm run test
npm --workspace=@cryptix/api run test:e2e
npm run build
npx playwright test
```

Browser and integration tests may require configured services and seeded fixtures. Never run load tests against a live competition without authorization. Test retries, duplicate submissions, simultaneous release and close, team isolation, expired sessions, pause/resume, and result reconciliation. Include reproducible evidence with pull requests.

## Database changes

Create migrations locally with npm run db:migrate. Review SQL and preserve uniqueness, foreign keys and transactional invariants. Apply production migrations once with the workspace db:migrate:deploy command using an approved connection. Back up and rehearse restoration first. Avoid destructive resets and development seeding in production.

## Troubleshooting

- API fails at startup: inspect environment validation and database reachability.
- Login fails: check origin, cookie settings, session validity and throttling.
- Evidence fails: verify private storage credentials, object existence, checksums and signed URL expiration.
- Readiness fails: inspect database and maintenance state; use authorized operational metrics.
- Scores disagree: stop and reconcile against Solve records; never manually patch scores to hide discrepancies.

## Operational references

Read [Architecture](ARCHITECTURE.md), [Production deployment](PRODUCTION_DEPLOYMENT_GUIDE.md), [Event-day runbook](EVENT_DAY_RUNBOOK.md), [Security policy](../SECURITY.md) and [Contribution guide](../CONTRIBUTING.md). Historical reports describe particular commits and environments; revalidate against the current deployment.
