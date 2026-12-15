# CRYPTIX — Disaster Recovery Guide

## 1. Backup Scope
- PostgreSQL full schema, `Event`, `Team`, `Clue`, `ChallengeAnswerField`, `ChallengeVariant`, `VariantAnswerField`, `VariantResource`, `Submission`, `Solve`, `EventResult`, `TeamResult`, `AdminUser`, and `AdminAuditLog`.
- Private S3/R2/MinIO evidence objects (backed up independently with SHA-256 checksum verification).

## 2. Automated Verification (`scripts/backup-and-verify.ps1`)
Executed against `cryptix_dev` and restored into isolated `cryptix_restore_verify`:
- Backup file: `test-artifacts\backups\cryptix_dev-20261216-021724.dump` (`372,421` bytes)
- SHA-256: `e83223078210aba90a5a0882a90e5d909d7041e0b64ef4321a2bc2c135548476`
- Verified integrity tuple (`Event|Team|Solve|SUM(Team.score)|SUM(Solve.awardedPoints)`): `50|85|156|15600|15600` (exact match).
