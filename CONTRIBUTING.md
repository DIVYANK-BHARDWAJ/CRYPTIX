# Contributing to CRYPTIX

Thank you for helping improve CRYPTIX. Quality contributions make the competition more fair, observable, operable and accessible. **Please read [LICENSE](LICENSE) first:** this is a public, source-available repository, not an open-source project granting unrestricted reuse rights.

## 1. Before you start

- Read [README.md](README.md), [SECURITY.md](SECURITY.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) and [developer guide](docs/DEVELOPER_GUIDE.md).
- Search existing issues and pull requests. For large architectural changes, open an issue to discuss the use case and migration impact before writing code.
- Do not post vulnerabilities publicly. Follow the private disclosure process in `SECURITY.md`.
- Make sure you have the right to submit your contribution. Do not paste employer-owned code, copyrighted challenge material, private participant data, or code whose license is incompatible with the project's intended terms.
- A PR is a proposal, not a promise of acceptance or a grant of reuse rights. Maintainers may require a separate written contribution agreement or clarification of licensing before merging.

## 2. Local workflow

```bash
git clone https://github.com/DIVYANK-BHARDWAJ/CRYPTIX.git
cd CRYPTIX
npm ci
cp .env.example .env
# Set unique local-only secrets.
docker compose up -d
npm run s3:init
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Use a new branch for your change: `git switch -c fix/short-description` or `feat/short-description`. Branch naming is a recommendation, not an enforced policy.

## 3. Rules for changes

**Backend:** Keep authorization and input validation on the API. Prefer modules and services that preserve bounded responsibilities. Do not bypass `Event`/`Team` transactional safeguards, server clock, row locks, score reconciliation or idempotency. Database constraint changes must ship with Prisma migrations and corresponding regression tests.

**Frontend:** Keep sensitive secrets out of Vite bundles. Preserve mobile layouts, keyboard accessibility, understandable empty/error states and correct participant waiting states. Treat backend responses as authoritative, not local clocks or cache guesses.

**Evidence:** Keep production solutions and seeds confidential. Generated assets must be reproducible for an event/team, independently checkable and restricted to authorized teams. Changes to answer normalization or variant generation require compatibility analysis for already prepared events.

**Operations:** Never change deployment configs without describing rollback, secrets and migration implications. Preserve confidential audit data and use approved backups. Keep benchmark claims attached to a reproducible environment and invocation.

**Docs:** Document what the code currently does. Label a design target or proposed feature explicitly. Do not call an unexecuted 60-minute test 'passed'.

## 4. Verification checklist

Run applicable checks before requesting review:

```bash
npm run typecheck
npm run lint
npm run test
npm --workspace=@cryptix/api run test:e2e
npm run build
npx playwright test
```

Some integration/browser tests require a running PostgreSQL database, MinIO, fixtures and installed browser dependencies. If a test cannot run, explain why; never mark an unexecuted check as passing. When changing competition rules, add tests for event status, question release, deadline boundaries, retries, score integrity, cross-team authorization and admin-versus-team permissions.

## 5. Pull request expectations

Use the supplied PR template. Explain motivation, implementation, tests run, screenshots for UI changes, migrations and backward compatibility, operational risks and rollback instructions. Small cohesive PRs are easier to review than unrelated batches. Do not include generated local artifacts or secrets.

Recommended commit format: `feat(area): summary`, `fix(area): summary`, `docs: summary`, `test(area): summary`, `refactor(area): summary`, `chore: summary`. This is guidance, not a configured commit hook.

## 6. Review process

Reviewers prioritize correctness, least privilege, fairness under concurrency, data migration safety, test quality and clarity. Changes to answers, scoring and event control need stronger review than routine UI text. Respond to comments with reasoning and revised tests; avoid force-pushing over unresolved review without coordination. Maintainers have final discretion about what gets merged.

## 7. Acknowledgement

Accepted contributors may be acknowledged in release notes or project documentation with consent. Submitting code does not automatically establish co-ownership of the repository or rights to commercially deploy it.