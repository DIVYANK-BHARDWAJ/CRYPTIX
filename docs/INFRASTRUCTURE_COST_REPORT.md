# CRYPTIX — Infrastructure Provider Verification & Cost Report

## 1. Verified Provider Limits (Official Documentation Check)
- **Vercel (Frontend CDN)**:
  - *Hobby ($0/mo)*: 100 GB Fast Data Transfer, 1M CDN requests, hard pause on overage, non-commercial use only.
  - *Pro ($20/mo per seat)*: Includes $20 usage credit, commercial/event use permitted, no hard-stop pauses, spend management.
- **Neon PostgreSQL (Database)**:
  - *Free ($0/mo)*: 100 CU-hours/mo, 1 GB storage/project, 5 GB egress, auto-suspends after 5 min inactivity (cold-start risk), up to 10,000 pooled connections.
  - *Launch ($0.106/CU-hr, $0.35/GB-mo)*: Autoscales up to 16 CU (64 GB RAM), no monthly base fee, read replicas & PITR available.
- **Cloudflare R2 (Private Evidence Storage)**:
  - *Free Tier ($0/mo)*: 10 GB-month storage, 1M Class A ops (writes), 10M Class B ops (reads), **$0.00 egress**.
  - *Paid*: $0.015–$0.0185/GB-mo storage, $4.50/M Class A, $0.36/M Class B, $0.00 egress.
- **Upstash Redis (Shared Cache & Emergency State)**:
  - *Free ($0/mo)*: 250 MB, 500K commands/mo, 10 GB bandwidth, 10K cmd/s.
  - *PAYG / Fixed 250MB ($10/mo)*: $0.20/100K commands (or flat $10/mo with 50 GB bandwidth).

## 2. Deployment Configurations
| Configuration | Components | Estimated Competition-Month Cost | Headroom & Risk |
| :--- | :--- | :--- | :--- |
| **Lowest-Cost Feasible** | Vercel Hobby + Neon Free (warmed) + R2 Free + Upstash Free + 1x VM | ~$5–$10/mo (VM only) | Risk: Neon 5-min auto-suspend cold starts & Vercel hard cap. |
| **Recommended Reliability-Focused** | Vercel Pro ($20) + Neon Launch (~$15–$25) + R2 Free ($0) + Upstash PAYG/Fixed ($10) + 2x Always-On Backend VMs ($24–$40) | **~$69–$95 / competition month** | High headroom for 500+ active teams, zero cold starts, 2-instance backend HA. |

*Note: No billable cloud resources have been provisioned; organizer approval is required before provisioning.*
