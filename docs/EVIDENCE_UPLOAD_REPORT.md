# CRYPTIX — Evidence Upload & Storage Report

**Storage Provider**: Supabase Storage (S3-compatible path-style API)  
**Bucket**: `cryptix-vault` (`ap-southeast-1`, Private)  
**Organizer Reference Package**: `C:\Users\DIVYANK BHARDWAJ\Downloads\CRYPTIX_V4_organizer` (`42` files: `20` PDFs, `10` XLSX, `7` JSON, `5` PNG, `0` audio)

## 1. Storage Verification Results
- **Connectivity & Privacy**: Verified via `S3StorageService` (`putObject`, `objectExists`, `getObjectBuffer`, `generatePresignedDownloadUrl`, `DELETE`).
- **Checksum Integrity**: Uploaded object SHA-256 matched retrieved object SHA-256 (`sha256Match: true`).
- **Access Control**:
  - Signed download URL (`60s` TTL): `HTTP 200`
  - Public Supabase object URL: `HTTP 400` (denied)
  - Unauthenticated S3 `GET`: `HTTP 403` (denied)
- **V4 Pipeline Verification (`LOCAL_S3_VERIFY`)**:
  - Generated 10 deterministic case variants and uploaded **40/40** resources to `cryptix-vault` (`verifiedCount: 40, failedCount: 0`) for an isolated synthetic team.
- **Render Verify Discrepancy**: Calling `POST /admin/events/:id/variants/verify` on `https://cryptix-api.onrender.com` returned `verifiedCount: 0, failedCount: 40`, indicating Render's `S3_*` environment variables must be confirmed to match `.env.render.local` (`S3_BUCKET=cryptix-vault`, `S3_REGION=ap-southeast-1`, `S3_FORCE_PATH_STYLE=true`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`).

## 2. Scale & Quota Projection (50 Participants / 13–50 Teams)
| Registered Teams | Variants (`10/team`) | Evidence Objects (`40/team`) | Est. Storage (~360 KB/team) | Est. Egress (1 download/file) | Supabase Free Allowance (1 GB Storage / 5 GB Egress) |
|---|---|---|---|---|---|
| **13 teams** (4/team, 50 users) | 130 | 520 | ~4.7 MB | ~4.7 MB | `<1%` storage, `<1%` egress |
| **50 teams** (1/team, 50 users) | 500 | 2,000 | ~18 MB | ~18 MB | `~1.8%` storage, `<1%` egress |
| **125 teams** (4/team, 500 cap) | 1,250 | 5,000 | ~45 MB | ~45 MB | `~4.5%` storage, `~1%` egress |
| **500 teams** (1/team, 500 cap) | 5,000 | 20,000 | ~180 MB | ~180 MB | `~18%` storage, `~3.6%` egress |

*Note: Real production team evidence is generated **after registration freezes** so variants map strictly to actual registered teams.*
