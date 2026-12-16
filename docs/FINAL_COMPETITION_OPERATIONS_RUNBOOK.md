# CRYPTIX — Final Competition Operations Runbook (Zero-Cost)

1. **T-24h to T-2h (Registration & Content):**
   - Open self-service registration early so teams do not exceed ~5 simultaneous registrations/25s.
   - Freeze registration before generating variants.
   - Generate team variants in batches of `≤13` teams via Admin UI (or run `npm run content:generate` locally against `.env.render.local`), then run **Verify Storage Checksums**.
2. **T-15m (Warm-Up & Staggered Login):**
   - Hit `https://cryptix-api.onrender.com/api/v1/health/ready` to wake Render Free & Neon.
   - Instruct teams to log into the Waiting Lobby over a **5–10 minute staggered window** (`≤10` simultaneous logins at once).
3. **T-0 (Event Start):**
   - In **Event Control**, click **Prepare Event** → **Start Competition**.
4. **During Live Round (60 min):**
   - Enforce 1 gameplay device per team physically (`13–25` devices; supports up to `75–100` sustained devices).
   - Never run variant generation during live gameplay.
   - If an unexpected outage occurs, use **Pause Competition** in **Event Control** to preserve fair elapsed time.
