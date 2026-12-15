# CRYPTIX — Database High Availability Guide

## 1. Single-Writer Authority
CRYPTIX enforces **exactly one authoritative PostgreSQL writer** at all times. Application-level sharding, round-robin writes, and multi-primary writes are prohibited because `Event` (`FOR SHARE`/`FOR UPDATE`) and `Team` (`FOR UPDATE`) locks must serialize within a single authoritative transaction log.

## 2. Three-Database Recovery Topology
1. **Primary Database**: Authoritative read/write PostgreSQL 16 instance (Neon Launch with pooled runtime connection string and bounded Prisma pool).
2. **Synchronized Standby / Read Replica**: Provider-managed streaming/wal-backed standby for read offloading or controlled promotion.
3. **Independent Disaster-Recovery Target**: Encrypted `pg_dump -Fc` snapshots stored independently from the primary database provider (`scripts/backup-and-verify.ps1`).

## 3. Connection Pool & Timeout Rules
- Always use the pooled `DATABASE_URL` at runtime and `DIRECT_DATABASE_URL` only for `prisma migrate deploy` and `pg_dump`.
- Keep scoring transactions short; never perform S3 uploads, HTTP calls, or Argon2id hashing inside database transactions.
