<div align="center">

# CRYPTIX

### INVESTIGATE. DECODE. CONQUER.

**A server-authoritative digital forensics competition engine where every clue is evidence, every answer is a transaction, and every result is auditable.**

[![TypeScript](https://img.shields.io/badge/TypeScript-Full--stack-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![NestJS](https://img.shields.io/badge/NestJS-API-E0234E?logo=nestjs&logoColor=white)](https://nestjs.com/)
[![React](https://img.shields.io/badge/React-UI-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Transactional-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io/)
[![License](https://img.shields.io/badge/License-Proprietary-black)](LICENSE)

**[Live frontend](https://cryptix-frontend.onrender.com)** · **[Architecture](docs/ARCHITECTURE.md)** · **[Competition engine](docs/COMPETITION_ENGINE.md)** · **[Security](SECURITY.md)** · **[Developer guide](docs/DEVELOPER_GUIDE.md)** · **[Operations](docs/FINAL_ORGANIZER_RUNBOOK.md)**

</div>

---

> **What is CRYPTIX?** CRYPTIX is an end-to-end platform for running live, timed, team-based investigative competitions. Organizers control event progression and release questions; participants inspect role-specific forensic evidence, cross-reference facts, and submit structured findings. The backend—not the browser—determines access, time, correctness, scores, and official qualification.

![CRYPTIX landing experience](docs/screenshots/cloud-01-landing.png)

## The mission

Most quiz platforms treat challenges as independent text prompts. CRYPTIX treats each round as an investigation: evidence has provenance, facts may contradict, teams encounter distinct yet reproducible case data, and admins must retain operational control during a live event. The **NEXORA Technologies — The Founder's Crisis** scenario combines finance, governance, incident reconstruction and documentary analysis into ten sequential cases.

This repository is a working competition application and operational toolkit—not just a UI prototype. It contains the participant experience, administrator command center, versioned PostgreSQL schema, private evidence workflow, deterministic content generation, tests, benchmarking scripts, and recovery runbooks. **Claims of scale should be read alongside the capacity caveats below.**

## At a glance

| Dimension | Implementation |
| --- | --- |
| Application | React 19 + Vite 6 + Tailwind CSS 4 / NestJS 12 + TypeScript |
| Design | Obsidian Gold-inspired responsive participant and organizer interfaces |
| Data | PostgreSQL, Prisma migrations, transactional submission and result records |
| Authentication | Separate team/admin sessions, Argon2id, HttpOnly cookies, CSRF checks |
| Evidence | Private S3-compatible object storage; short-lived authorized download URLs |
| Competition | Ten operator-controlled questions; one active question per event |
| Variants | Deterministic team-specific evidence and answer vectors, without paid AI APIs |
| Operations | Administrative audit logs, preflight readiness, backups, health checks, exports |
| Deployment | Documented Render/Neon/Supabase/Upstash deployment and Docker-based local development |
| Monorepo | npm workspaces: `apps/api`, `apps/web`, `packages/shared` |

## The experience

<table>
<tr><td width="50%"><strong>Organizer control center</strong><br/><img src="docs/screenshots/cloud-03-admin-dashboard.png" alt="CRYPTIX administrator dashboard" /></td><td width="50%"><strong>Mobile registration</strong><br/><img src="docs/screenshots/cloud-04-mobile-register.png" alt="CRYPTIX mobile team registration" /></td></tr>
<tr><td><strong>Team creation</strong><br/><img src="docs/screenshots/reg-02-team-created.png" alt="CRYPTIX team created" /></td><td><strong>Waiting lobby</strong><br/><img src="docs/screenshots/cloud-06-mobile-lobby.png" alt="CRYPTIX mobile lobby" /></td></tr>
</table>

### For participants

1. **Form or join a team.** Register, manage the roster and authenticate using event/team credentials.
2. **Enter the waiting lobby.** The backend controls when the event and first investigation are available.
3. **Investigate the released case.** Explore team-specific PDF, spreadsheet, JSON and image evidence; distinguish authoritative documents from misleading drafts.
4. **Submit findings.** Validation occurs on the server, with idempotency controls to prevent retries from producing double credit.
5. **Continue together.** A team that does not solve a question before it closes receives zero for that question—not elimination from later questions.
6. **See official results when published.** Final ranking and qualification are separate from an unfinalized live scoreboard.

### For organizers

- Create and configure competitions, teams, rosters, challenges, evidence and registration windows.
- Control event lifecycle: `DRAFT → READY → LIVE ⇄ PAUSED → FINISHED`, with cancellation safeguards.
- Release `Q01`–`Q10` individually via a guarded `LOCKED → RELEASED → CLOSED` workflow.
- Monitor progress, submissions, health indicators, evidence readiness and audit history.
- Reconcile derived scores against immutable solve records before finalizing and publishing results.
- Export registration, investigation and final leaderboard data for offline review.

## How CRYPTIX works

```mermaid
flowchart LR
    B[Participant browser<br/>React + Vite] -->|HTTPS + session/CSRF| API[NestJS API<br/>modular monolith]
    A[Organizer browser<br/>Admin command center] -->|Privileged HTTPS| API
    API --> AUTH[Authentication & authorization]
    API --> EVENT[Event / question control]
    API --> SUB[Submission & scoring engine]
    API --> EVID[Evidence authorization]
    AUTH --> PG[(PostgreSQL + Prisma)]
    EVENT --> PG
    SUB --> PG
    EVID --> PG
    EVID --> S3[(Private S3-compatible storage)]
    API -.-> REDIS[(Redis optional/shared cache)]
    GEN[Deterministic content generator<br/>Python] -->|Variants and checksums| S3
    GEN -->|Metadata & answer digests| PG
```

**Trust boundary:** The React interface presents state; it does not decide question availability, deadlines, score, answer correctness or which evidence a team may retrieve. All sensitive decisions belong to authenticated backend services and durable data constraints.

### Question-release invariants

```mermaid
stateDiagram-v2
    [*] --> LOCKED
    LOCKED --> RELEASED: Admin releases next question
    RELEASED --> CLOSED: Admin closes question
    CLOSED --> [*]
```

For each event, a partial PostgreSQL unique index ensures **at most one** `RELEASED` question. A new release requires the previous published question to be closed. The frontend distinguishes `WAITING_FOR_QUESTION`, `ACTIVE`, and `SOLVED_WAITING`. Full details: [admin-controlled question release specification](docs/ADMIN_QUESTION_RELEASE_SPEC.md).

### Why variants matter

Rather than giving every team identical static answers, CRYPTIX generates **deterministically varied evidence** from protected seed material and stable team/event identifiers. The V4 scenario uses multi-document investigation, structured field validation and authority traps. The generator can independently verify generated findings and evidence integrity before an event. **“AI-resistant” is an objective of the puzzle design, not a claim that external AI can never solve the cases.** See [content generation](docs/CONTENT_GENERATION_GUIDE.md) and [AI-resistance testing methodology](docs/AI_RESISTANCE_TEST_PROTOCOL.md).

## Tech stack

| Layer | Technologies | Purpose |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Zod, Lucide | Participant workflows and organizer dashboard |
| Backend | NestJS, Node.js, TypeScript, class-validator, Zod | Modular application API and validation |
| Persistence | PostgreSQL, Prisma ORM | Relational integrity, migrations, audit and scoring transactions |
| Authentication | Argon2id, session cookies, CSRF double-submit checks | Team/admin login and mutation protection |
| Caching | ioredis / Redis, local cache fallback per deployment mode | Shared control state and request reduction |
| Evidence | Python generator, MinIO or private S3-compatible storage | Reproducible files and authorized access |
| Infrastructure | Docker, Docker Compose, Nginx reference config | Local development and deployment patterns |
| Testing | Vitest, Playwright, Supertest, k6 test scripts | Unit, integration, browser and load tests |

## Repository layout

```text
CRYPTIX/
├── apps/
│   ├── api/                  # NestJS API, controllers, services, Prisma schema/migrations
│   └── web/                  # React/Vite participant and admin frontend
├── packages/shared/         # Shared TypeScript contracts
├── puzzles/generators/      # Deterministic evidence and scenario generator
├── scripts/                 # Provisioning, preflight, benchmark and operations scripts
├── tests/                   # Browser rehearsals and load scripts
├── docs/                    # Architecture, testing, operations, recovery and reports
├── deploy/                  # Nginx load-balancer reference configuration
├── .github/workflows/       # Existing backup / evidence preparation automation
├── docker-compose.yml       # Local PostgreSQL + MinIO
├── docker-compose.ha.yml    # Additional HA configuration
├── .env.example             # Non-secret environment template
└── package.json             # npm workspace scripts
```

## Run it locally

**Prerequisites:** Node.js 20+, npm 10+, Docker with Compose, Git; Python and generator dependencies for evidence generation (consult `puzzles/README.md` and the generator documentation).

```bash
git clone https://github.com/DIVYANK-BHARDWAJ/CRYPTIX.git
cd CRYPTIX
npm ci
cp .env.example .env
# Change local secrets; never use sample values in public deployment.
docker compose up -d
npm run s3:init
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

On Windows PowerShell, copy the template with `Copy-Item .env.example .env`. By default, the web UI is served at **http://localhost:5173**, the API at **http://localhost:3001/api/v1**, PostgreSQL on host port **5433**, and MinIO on ports **9000/9001**. Swagger is exposed at **http://localhost:3001/api/docs** in non-production environments. If Prisma cannot read the root `.env`, provide the environment to the API workspace as described in [the developer guide](docs/DEVELOPER_GUIDE.md).

**Never run production with `.env.example` secrets or local development passwords.** Production requires protected, rotated credentials and controlled migrations; read [SECURITY.md](SECURITY.md) and [production deployment guide](docs/PRODUCTION_DEPLOYMENT_GUIDE.md).

### Useful commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Run API and frontend concurrently |
| `npm run build` | Build shared package, API and frontend |
| `npm run typecheck` | Type-check all workspaces |
| `npm run lint` | Lint all workspaces |
| `npm run test` | Run API and frontend tests |
| `npm --workspace=@cryptix/api run test:e2e` | Run API end-to-end tests |
| `npx playwright test` | Run Playwright tests (browser installation may be required) |
| `npm run db:generate` | Generate Prisma client |
| `npm run db:migrate` | Apply local development migrations |
| `npm run admin:create` | Create an administrator securely via interactive CLI |
| `npm run admin:reset-password` | Reset an administrator password |
| `npm run content:import -- --eventId=<UUID>` | Import the production case bank for an event |
| `npm run content:generate -- --eventId=<UUID>` | Generate and upload team-specific evidence |
| `npm run content:verify -- --eventId=<UUID>` | Verify uploaded evidence objects |
| `npm run content:readiness -- --eventId=<UUID>` | Check readiness before running an event |

Read [DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md) for the complete workflow, debugging and contribution standards.

## Competition integrity: the engineering details

**Idempotency.** A client-generated `requestId` uniquely identifies an answer attempt for a team. Replaying the same request returns its original outcome; reusing the ID with altered content is rejected. This prevents duplicate solves from network retries.

**Transactional correctness.** Submission processing checks event state, authoritative clock and team eligibility; coordinates row locks, persists submission history, and creates each `Solve` once. Database uniqueness constraints act as a second line of defense.

**Deterministic ranking.** Official ranking derives from persisted solve records and documented tie-breakers rather than browser-generated metrics. Results are finalized then separately published. No organizer-facing convenience action should silently rewrite a solve or award manual points.

**Evidence confidentiality.** Evidence objects are private; the API authorizes access before issuing short-lived signed URLs. Answer digests do not belong in frontend payloads.

**Observability.** Correlation IDs, structured redacted logs, health probes, administrative audit trails, and operational checklists help diagnose failures without exposing secrets.

**Event resilience.** Pause/resume and maintenance recovery are designed to preserve fair active time. Backup, recovery, preflight and incident documentation are included in `docs/`.

## Performance: targets vs evidence

It is important to distinguish **architectural targets**, **local tests**, and **verified cloud capacity**.

| Metric | Documented evidence or status |
| --- | --- |
| Design ambition | 250–500+ concurrent participants; not a universal production guarantee |
| V4 content scale test | 500 team answer vectors and 20,000 evidence resources in a documented generation run |
| Sustained production test | 150 concurrent devices for 15 minutes, with 0 integrity failures in the final capacity certification |
| Short production screening | 200 concurrent devices for 3 minutes; no longer-duration guarantee |
| Suggested capacity on recorded Render Free deployment | 100 devices with staggered logins and prepared variants |
| 250/500 devices on recorded single free instance | **No-go** in the capacity certification |
| Full 60/120-minute cloud endurance | Reports differ by environment and run; read each report before claiming certification |

See [final production capacity certification](docs/FINAL_PRODUCTION_CAPACITY_CERTIFICATION.md), [cloud testing](docs/CLOUD_LOAD_TEST_REPORT.md), and [production deployment report](docs/FINAL_PRODUCTION_DEPLOYMENT_REPORT.md). Benchmark results are **point-in-time observations**, dependent on hardware, traffic patterns, cache state, test scripts, and external platform limits.

## Security model

CRYPTIX treats competition fairness as a security requirement. Privileged event actions, answer material, secret-bearing configuration, team identity and official results cross different trust boundaries. Major controls include Argon2id password hashing, server-stored session verifiers, HttpOnly cookies, CSRF validation, rate limiting, strict DTO validation, parameterized database access, audit logs, private evidence storage and checksum verification.

Security reporting is confidential: follow [SECURITY.md](SECURITY.md). **Do not open public vulnerability issues, submit real credentials to test environments or conduct unauthorized stress tests against a live event.**

## Documentation index

| Document | Focus |
| --- | --- |
| [Developer guide](docs/DEVELOPER_GUIDE.md) | Clone, configure, run, test and debug |
| [Architecture](docs/ARCHITECTURE.md) | Services, data and request lifecycle |
| [Competition engine](docs/COMPETITION_ENGINE.md) | Transactions, timing, scoring and rankings |
| [API contract](docs/API_CONTRACT.md) | API conventions and endpoint catalog (verify current code for changes) |
| [Admin guide](docs/ADMIN_GUIDE.md) | Organizer UI and account operations |
| [Question release](docs/ADMIN_QUESTION_RELEASE_SPEC.md) | Sequential release state machine and invariants |
| [Content generation](docs/CONTENT_GENERATION_GUIDE.md) | Scenario generator and evidence verification |
| [Security policy](SECURITY.md) | Reporting and controls |
| [Production deployment](docs/PRODUCTION_DEPLOYMENT_GUIDE.md) | Hosting, migrations and rollout |
| [Event runbook](docs/FINAL_ORGANIZER_RUNBOOK.md) | Operating a competition |
| [Capacity certification](docs/FINAL_PRODUCTION_CAPACITY_CERTIFICATION.md) | Verified limits and caveats |
| [Decision record](docs/DECISIONS.md) | Why key trade-offs were made |

## Contributing, conduct and license

Read [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and [SECURITY.md](SECURITY.md) before proposing changes. Issues and pull requests are welcome for discussion, but **source availability does not imply an open-source license**. The repository is distributed under the restrictive [LICENSE](LICENSE); seek written permission before copying, modifying, deploying or redistributing the code beyond applicable legal exceptions.

---

<div align="center">

**CRYPTIX — Built for investigation. Engineered for integrity.**

Maintained by [Divyank Bhardwaj](https://github.com/DIVYANK-BHARDWAJ) · [View source](https://github.com/DIVYANK-BHARDWAJ/CRYPTIX)

</div>