# CRYPTIX — Automated Encrypted Database Backup Guide

## 1. GitHub Actions Workflow
- Workflow file: `.github/workflows/db-backup.yml`
- Triggers: scheduled cron + `workflow_dispatch` manual run.
- PostgreSQL client: `postgresql-client-18` (matching Neon PostgreSQL 18.7).
- Encryption: AES-256-CBC with PBKDF2 (`openssl enc -aes-256-cbc -pbkdf2 -salt`), SHA-256 checksum recorded, uploaded as a GitHub Actions workflow artifact.

## 2. Required GitHub Repository Secrets
- `DIRECT_DATABASE_URL`: Neon direct PostgreSQL connection string (`ep-holy-union-bie6d58u.c-5.ap-southeast-1.aws.neon.tech`).
- `BACKUP_ENCRYPTION_KEY`: High-entropy passphrase used by OpenSSL to encrypt/decrypt `.sql.gz.enc` backups.

## 3. Manual Pre-Event Backup & Restore Verification
Always verify a fresh backup artifact before starting the competition and keep the Supabase Recovery PostgreSQL (`RECOVERY_DATABASE_URL` in `.env.production.local`) synchronized for disaster recovery.
