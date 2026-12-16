# CRYPTIX — Load Test Reproduction Guide

All benchmarks in this report are 100% reproducible against the deployed environment using `.env.render.local` (never committed to Git).

## 1. Preflight Verification
```powershell
npx tsx scripts/preflight-verify.ts
```
Verifies frontend HTTP 200, `/health/live`, `/health/ready`, V4 question bank import, unpublish/republish, 1-team (40-file) variant generation on Render, S3 checksum verification, team login, and 4 signed S3 downloads.

## 2. Progressive Concurrency Ladder (1 to 100 Users)
```powershell
npx tsx scripts/capacity-benchmark.ts --suite=ladder
```
Runs stages `1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 70, 80, 90, 100` (1 team per user) with automatic safety abort on `errPct > 1%`, `p95 > 10,000 ms`, or any PostgreSQL scoring integrity mismatch.

## 3. Boundary Repeatability (3×)
```powershell
npx tsx scripts/capacity-benchmark.ts --suite=boundary --users=20 --repeats=3
```

## 4. Category Benchmarks (Frontend, Login, Collaborative) & Registration
```powershell
npx tsx scripts/capacity-benchmark.ts --suite=categories
npx tsx scripts/capacity-benchmark.ts --suite=reg
```

## 5. Evidence Generation, S3 Downloads & Concurrent Admin Monitoring
```powershell
npx tsx scripts/capacity-benchmark.ts --suite=ev_and_admin
```

## 6. Sustained Realistic Polling Workload
```powershell
npx tsx scripts/capacity-benchmark.ts --suite=sustained --users=20 --minutes=5
npx tsx scripts/capacity-benchmark.ts --suite=sustained --users=50 --minutes=5
```
