# Security Policy — CRYPTIX

CRYPTIX is a live, time-sensitive competition platform. Security is not limited to protecting accounts: it includes preserving the confidentiality of evidence, integrity of answers and scores, fairness of timed access, auditability of organizer actions, and recoverability during operational incidents.

## 1. Supported versions and reporting scope

Security fixes are prioritized for the current `main` branch and any actively deployed production revision explicitly maintained by the repository owner. Previous commits, forks, local modifications and unsupported installations are not guaranteed to receive patches. No public security service-level agreement is offered.

**In scope:** authentication/session/CSRF bypasses, cross-team evidence access, administrator privilege escalation, answer disclosure, tampering with progression/ranking/results, injection, stored XSS, unsafe uploads, storage exposure, sensitive data leakage, replay or idempotency abuse, rate-limit bypasses, audit log tampering, material denial-of-service and infrastructure misconfiguration that exposes sensitive data.

**Out of scope without explicit authorization:** physical attacks, third-party service infrastructure unrelated to CRYPTIX, social engineering of organizers or participants, brute force of real user accounts, destructive tests, sustained load tests against production, and reports consisting solely of missing headers without a demonstrated impact.

## 2. Private disclosure

**Do not open a public issue or pull request containing vulnerability details.** Prefer GitHub's private vulnerability reporting option for this repository, if it is enabled: [Security advisories](https://github.com/DIVYANK-BHARDWAJ/CRYPTIX/security/advisories). If unavailable, contact the maintainer privately through their [GitHub profile](https://github.com/DIVYANK-BHARDWAJ) and request a secure reporting channel. Do not send exploit details or credentials through public comments. A private channel and timeline must be agreed before submitting sensitive details.

Include:

- Vulnerability class, affected component and tested revision/commit.
- Expected vs observed result and likely impact, including which role/tenant boundary is crossed.
- Minimal reproducible steps against a locally owned or explicitly authorized environment.
- Sanitized request/response examples (remove cookies, credentials, tokens and participant data).
- Prerequisites, risk rating, suggested mitigation and whether any data was accessed.
- Disclosure constraints and a contact channel for follow-up.

We aim to acknowledge reports and coordinate a fix promptly, but **do not promise a specific response or remediation window**. Public disclosure should occur only after a coordinated decision; urgent exploitation or legal obligations may require a different process.

## 3. Safe research expectations

Use a local deployment or a dedicated environment for which you have written permission. Use synthetic teams, events and evidence. Stop once the impact is demonstrated. Do not access, copy, modify or delete another team's data. Do not degrade availability, bypass competition rules during a live round, upload malware, or disclose private answer material. Respect third-party platform terms. Safe-harbor guarantees are **not** provided by this document.

## 4. Threat model

| Asset / boundary | Principal risks | Defensive design |
| --- | --- | --- |
| Team authentication | Credential guessing, cookie theft, fixation, session replay | Argon2id, random session tokens, hashed server-side token verifiers, cookie flags, session revocation, throttling |
| Admin account | Privilege escalation or fraudulent event controls | Separate admin guard/session, CLI provisioning, audit records, CSRF checks |
| Answer integrity | Plaintext answer leaks, tampered submissions, duplicate credit | HMAC-derived answer digests, server-side verification, idempotency key, transactional row locks, unique solve constraints |
| Event timing | Client clock manipulation, early access, unfair pause accounting | Server-authoritative timestamps, event state checks, serialized transitions and persisted pause records |
| Question access | Viewing locked/closed cases or resources | Release-state authorization, single-released-question DB index, scoped evidence access |
| Team-specific evidence | Cross-team object enumeration or leaked storage credentials | Private bucket, opaque object keys, short-lived signed URLs, event/team authorization |
| Official rankings | Score corruption or early results disclosure | Solve-based reconciliation, deterministic ordering, finalization separate from publication |
| Operational data | Logs/exports disclosing credentials or malicious CSV cells | Structured redaction, sanitized exports, restricted admin actions |
| Availability | Auth CPU exhaustion, common-NAT throttling, cache outages | Concurrency limits, explicit throttling strategy, readiness and incident runbooks |

## 5. Existing engineering protections

### Authentication and authorization

- Password and credential verification uses Argon2id; do not replace it with unsalted fast hashes.
- Session cookies are intended to be `HttpOnly`, `Secure` in production and appropriately `SameSite` scoped. The separate admin and team sessions must not be interchangeable.
- Authenticated unsafe HTTP methods use the double-submit CSRF mechanism, comparing the cookie with the `X-CSRF-Token` header.
- Authorization must be checked on every API operation **and** object lookup. Possession of a UUID, signed link or cached response is not a substitute for event/team authorization.
- Accounts, sessions and privileges must be revoked promptly when administrators reset credentials or disqualify a team.

### Answer and competition integrity

- Answer verifiers are keyed digests; raw accepted answers and secret keys must never appear in source, API responses, telemetry or exports.
- A submission is keyed by `(teamId, requestId)`. Retries must not create new `Solve` rows or double-award points; altered payloads with reused IDs must fail.
- Event and team locks must preserve correct ordering across concurrent submissions and admin controls.
- Deadline checks must use the server clock and documented strict boundary semantics.
- Question transitions must maintain the PostgreSQL invariant of one released question per event. Closing an unsolved question gives zero score without making the team ineligible for subsequent questions.
- `Solve` records and official result snapshots are not ordinary editable score fields. Integrity checks must precede result finalization.

### Application and infrastructure

- Use Helmet, restrictive CORS, DTO validation, request-size limits, safe exception handling and secret redaction.
- Keep PostgreSQL, Redis and S3 credentials private. Object storage buckets containing evidence must be private and public listing disabled.
- Validate content types, extension, object ownership, size and checksums of evidence; never trust client-supplied storage keys.
- Use HTTPS, secure cookies, approved proxy settings and a production CSP appropriate to the deployed frontend.
- Limit access to database, cache, object storage and backup credentials. Do not place any backend secret behind a `VITE_` environment prefix.
- Configure Redis-backed shared limits when distributing throttling across replicas; memory-backed limits are only instance-local.
- Instrument application health and retain minimum necessary audit evidence without logging submitted answers or raw secrets.

## 6. Required deployment checklist

Before any live event:

1. Generate unique random production secrets (at least 32 characters where validated) and store them in an approved secrets manager; never reuse example secrets.
2. Verify `NODE_ENV=production`, trusted frontend origin, HTTPS cookie behavior, CORS and CSRF with the actual deployed domains.
3. Ensure Prisma migrations are run exactly once in a controlled deployment job; verify `/api/v1/health/live` and `/api/v1/health/ready`.
4. Audit private S3 bucket policy, authorized signed-link lifetime, checksum validation and accidental object exposure.
5. Verify that future questions are inaccessible to participants, including indirect resource endpoints and cached responses.
6. Test team/admin role isolation, session revocation, double-submit handling, event-pause races and eligibility rules.
7. Pre-generate and independently verify evidence before a live event; protect variant seeds and answer digests.
8. Back up PostgreSQL, test restore steps and define responsible event-day operators.
9. Review capacity findings for the actual hosting plan; do not assume the 500-client design goal is a proven production SLA.
10. Run the preflight and organizer runbooks; keep a documented incident escalation and event pause procedure.

See [production security checklist](docs/PRODUCTION_SECURITY_CHECKLIST.md), [deployment guide](docs/PRODUCTION_DEPLOYMENT_GUIDE.md) and [organizer runbook](docs/FINAL_ORGANIZER_RUNBOOK.md).

## 7. Incident response

**Contain:** Pause the event or enter maintenance where appropriate; isolate compromised accounts/services, stop exposure and preserve relevant logs and timestamps. **Assess:** Identify assets, affected event/team scopes, earliest known exposure, affected credentials and whether scoring fairness changed. **Recover:** Rotate exposed secrets, revoke sessions, repair the defect, restore validated data if necessary, and run reconciliation. **Resume:** Only after health, integrity and access checks pass and organizers approve. **Review:** Record root cause, decision timeline, affected users, corrective actions and follow-up tests.

Do not publish personal data, credentials or exploit material in public postmortems.

## 8. Handling secrets in contributions

Never commit `.env`, runtime credentials, session cookies, signed URLs, live participant rosters or real answer material. If a secret is accidentally committed, **rotate it immediately**; deleting the commit or rewriting history does not invalidate a leaked credential. Use synthetic data in tests, documentation and screenshots.

## 9. Disclaimer

These are documented safeguards and expected operating practices, **not a guarantee of vulnerability-free software**, formal penetration-test certification, or permission to test live systems. Always verify the actual deployment configuration and current code before making a security claim.