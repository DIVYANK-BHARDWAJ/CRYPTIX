# CRYPTIX Architecture Decision Records

These records summarize the architecture visible in the repository. They are explanatory records, not claims of formal historical approval.

## ADR-001 — Modular monolith
**Decision:** Separate business capabilities into NestJS modules within one backend.
**Rationale:** Simplifies deployment, transactional coordination and debugging for a small engineering team.
**Trade-off:** Modules share runtime resources and deployment cadence. Revisit extraction only after profiling identifies a genuine independent scaling requirement.

## ADR-002 — PostgreSQL as transactional authority
**Decision:** Store competition state, submissions, solves and results in PostgreSQL.
**Rationale:** Constraints and transactions protect integrity across concurrent requests.
**Trade-off:** Connection pools, indexes and lock contention require monitoring. Cache data is not a substitute for durable state.

## ADR-003 — Server-authoritative clock and release
**Decision:** Enforce deadlines, pause/resume and question visibility on the API. Use a partial unique index to prevent multiple released questions per event.
**Rationale:** Client clocks and UI state cannot establish eligibility.
**Trade-off:** Network delays and operational interruptions require explicit rules and recovery procedures.

## ADR-004 — Deterministic evidence variants
**Decision:** Generate team-specific content offline from protected seeds, with independent verification.
**Rationale:** Reproducibility and differentiated evidence reduce simple answer sharing without external AI runtime dependency.
**Trade-off:** Generation and verification consume storage and compute. Variants must be checked for comparable difficulty; AI resistance is not AI immunity.

## ADR-005 — Private object storage
**Decision:** Keep evidence in private S3-compatible storage and authorize short-lived downloads.
**Rationale:** Avoid buffering large files in API memory and restrict access by team and released question.
**Trade-off:** Signed URLs remain bearer capabilities until expiry. Storage availability and credential hygiene are critical.

## ADR-006 — Idempotent transactional scoring
**Decision:** Identify retries by team and request ID, serialize conflicting submissions, and enforce solve uniqueness.
**Rationale:** Prevent duplicate points and preserve predictable outcomes under retries.
**Trade-off:** Lock ordering and transaction duration must be tested under contention.

## ADR-007 — Revocable sessions and keyed answer digests
**Decision:** Use Argon2id credential hashing, revocable cookie sessions, CSRF checks and keyed answer verification.
**Rationale:** Protect credentials and limit answer exposure.
**Trade-off:** Password verification is resource intensive; secret rotation requires planning. Hashing does not replace access control.

## ADR-008 — Cache-assisted reads and measured scaling
**Decision:** Use Redis where configured for shared cache/control state, and retain database authority for scoring.
**Rationale:** Reduce repeated read pressure and coordinate operational state.
**Trade-off:** Cache invalidation, outage behavior and multi-instance throttling must be verified. Deployment capacity depends on measured infrastructure, not architectural aspirations.

## Revisiting decisions
Propose changes with context, alternatives, security implications, failure modes, migration and rollback plans, and measured evidence. Link relevant pull requests and update this record when decisions change.
