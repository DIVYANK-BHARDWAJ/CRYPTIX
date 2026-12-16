# CRYPTIX — Horizontal Scaling Feasibility Report

- **Render Free Multi-Instance Analysis:** Render grants **750 free instance hours/month pooled across the entire workspace**. Running 2 always-warm API instances consumes ~2× hours (~15 days/month max), and without a paid/external zero-cost L7 load balancer (Cloudflare is excluded by Phase 08 constraints), browser clients cannot safely round-robin across two origins without split CORS/cookie/rate-limit complexity.
- **Shared State Readiness:** The codebase already uses Neon PostgreSQL, Upstash Redis (`control-only`), and Supabase S3, and Phase 08's 2s in-memory session cache is intentionally short-TTL so a single instance stays consistent.
- **Decision:** Keep the **single Render Free Web Service** architecture for the upcoming 50-participant (13–25 / up to 50 devices) and up to 100-device competition, as Phase 08 proved `75` and `100` devices pass 5-minute sustained workloads with `0` errors on one instance.
