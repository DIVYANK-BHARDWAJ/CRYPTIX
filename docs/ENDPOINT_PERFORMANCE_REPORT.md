# CRYPTIX — Endpoint-Level Performance Report

All measurements collected directly against `https://cryptix-api.onrender.com/api/v1` and `https://cryptix-frontend.onrender.com`.

| Category / Endpoint | Concurrency | Total / OK / Err | p50 (ms) | p90 (ms) | p95 (ms) | Max (ms) |
|---|---:|---|---:|---:|---:|---:|
| **Frontend Static (`GET /`)** | 50 | 50 / 50 / 0 | 227.2 | 240.6 | 247.1 | 635.2 |
| **Health Liveness (`/health/live`)** | 1 | 1 / 1 / 0 | — | — | — | < 200 |
| **Health Readiness (`/health/ready`)** | 1 | 1 / 1 / 0 | — | — | — | DB 6 ms |
| **Mixed Gameplay Reads** (`/auth/team/me`, `/event/status`, `/clues/current`, `/teams/me/progress`, `/teams/me/notebook`) | 20 (burst) | 100 / 100 / 0 | 444.4 | 1274.5 | 1295.1 | 1671.6 |
| **Mixed Gameplay Reads** (5-min polling) | 20 (sustained) | 2713 / 2713 / 0 | 78.4 | 284.6 | 324.1 | 1096.1 |
| **Mixed Gameplay Reads** (5-min polling) | 50 (sustained) | 6656 / 6656 / 0 | 70.2 | 291.6 | 500.5 | 2280.8 |
| **Mixed Gameplay Reads** | 50 (burst) | 250 / 250 / 0 | 1236.1 | 3370.9 | 3601.1 | 4398.4 |
| **Mixed Gameplay Reads** | 100 (burst) | 500 / 497+ / ≤3 | 3489.7 | 7214.3 | 8500.3 | 10690.9 |
| **Answer Submissions** (`POST /clues/answer`) | 20 (burst) | 40 / 40 / 0 | 1106.0 | 1494.6 | 1894.1 | 1894.4 |
| **Answer Submissions** (5-min polling) | 20 (sustained) | 20 / 20 / 0 | 666.9 | 942.1 | 1212.6 | 1212.6 |
| **Answer Submissions** (5-min polling) | 50 (sustained) | 50 / 50 / 0 | 1699.8 | 2591.6 | 2597.3 | 2901.2 |
| **Answer Submissions** | 50 (burst) | 100 / 100 / 0 | 2106.2 | 3795.2 | 3988.0 | 5000.4 |
| **Evidence Signed URL (`GET /clues/current/resources/:id/download`)** | 13 teams (52 files) | 52 / 52 / 0 | 405.0 | 899.4 | 977.2 | 1157.9 |
| **Supabase S3 Object Download** | 13 teams (52 files) | 52 / 52 / 0 | 107.7 | 326.4 | 414.7 | 612.1 |
| **Team Login (`POST /auth/team/login`)** | 5 | 5 / 5 / 0 | 6572.9 | 7600.0 | 7600.0 | 7600.0 |
| **Team Login (`POST /auth/team/login`)** | 10 | 10 / 10 / 0 | 10867.7 | 15129.0 | 15129.0 | 15129.0 |
| **Team Login (`POST /auth/team/login`)** | 20 | 20 / 14 / 6 | 19069.8 | 25004.6 | 25005.9 | 25005.9 |
| **Team Registration (`POST /registration/create-team`)** | 5 (+2 cap) | 7 / 5+2cap / 0 | 16099.4 | 22087.0 | 22087.0 | 22087.0 |
| **Team Registration (`POST /registration/create-team`)** | 10 (+2 cap) | 12 / 6 / 6 | 25005.6 | 25006.2 | 25006.3 | 25006.3 |
| **Admin Monitoring** (`dashboard`, `teams`, `leaderboard` under 13-team download) | 1 | 5 / 3 / 2 | 224.5 | 1014.0 | 1014.0 | 1014.0 |
