# CRYPTIX Support and Communication

## Choosing the right channel

| Request | Channel | Include |
| --- | --- | --- |
| Reproducible application bug | [GitHub issues](https://github.com/DIVYANK-BHARDWAJ/CRYPTIX/issues) | Revision, environment, sanitized steps, expected/actual result |
| Feature request | [GitHub issues](https://github.com/DIVYANK-BHARDWAJ/CRYPTIX/issues) | Use case, constraints, acceptance criteria |
| Code change proposal | [Pull requests](https://github.com/DIVYANK-BHARDWAJ/CRYPTIX/pulls) | Focused diff, tests, risks, screenshots if relevant |
| Security vulnerability | [Security policy](SECURITY.md) | Private, minimal reproducer—never disclose publicly |
| Licensing, commercial use or partnership | [Maintainer profile](https://github.com/DIVYANK-BHARDWAJ) | Intended use and requested permission |
| Live event access, ranking or disputes | Event's designated organizers | Team code, event context, relevant timestamps (no passwords) |

## Troubleshooting before filing an issue

1. Confirm you are using the latest intended branch/commit and Node/npm versions from `package.json`.
2. Read [README.md](README.md) and [developer guide](docs/DEVELOPER_GUIDE.md).
3. Check local dependencies with `docker compose ps`, API liveness and readiness endpoints, and sanitized logs.
4. Check if the behavior is expected for a waiting, paused, locked, closed or finished question/event state.
5. Reproduce with synthetic data and provide a minimal example without participant credentials, signed evidence links or secret keys.

## Response expectations

CRYPTIX is independently maintained. There is no guaranteed response time, free hosting SLA, paid support contract or guarantee that every request will be implemented. Issues can be closed when out of scope, unreproducible or inconsistent with repository terms.