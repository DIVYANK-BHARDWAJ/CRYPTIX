# CRYPTIX — Production Organizer Runbook

**Frontend**: `https://cryptix-frontend.onrender.com`  
**Backend API**: `https://cryptix-api.onrender.com/api/v1`  
**Admin Login**: `https://cryptix-frontend.onrender.com/admin/login`  
**Participant Registration**: `https://cryptix-frontend.onrender.com/play/register`  
**Participant Login**: `https://cryptix-frontend.onrender.com/play/login`

## 1. Pre-Event Setup (Already Completed)
- Production Neon event `CRYPTIX — The Founders Crisis` (`f63ced87-8897-4693-b6ca-31623a22f8fd`) initialized in `DRAFT` with `registrationStatus=CLOSED` and all 10 V4 cases imported.
- Production administrator provisioned via `npm run admin:create`.

## 2. Opening & Monitoring Registration
1. Sign in at `https://cryptix-frontend.onrender.com/admin/login`.
2. Navigate to **Teams → Self-Service Registration & Member Rosters**.
3. Verify `Min Team Size = 1`, `Max Team Size = 4`, `Max Teams = 500`, `Max Participants = 500` (or lower if capping at `50`).
4. Click **Open Registration**.
5. Participants register at `/play/register` (`/play/create-team` or `/play/join-team`). Monitor active teams/members and use **Export Roster CSV** for physical check-in.

## 3. Freezing Registration & Preparing Team-Specific Evidence
1. 15–30 minutes before start, click **Freeze Registration** in **Admin → Teams** (prevents late joins or team switching).
2. Generate deterministic V4 variants and upload to `cryptix-vault`:
   - **Option A (Admin UI)**: **Admin → Challenges → Generate Team Variants**, then **Verify Storage Checksums**.
   - **Option B (Offline CLI from organizer PC, recommended for speed/reliability)**:
     ```powershell
     # Load .env.render.local into environment, then run:
     npm run content:generate -- --eventId=f63ced87-8897-4693-b6ca-31623a22f8fd
     npm run content:verify -- --eventId=f63ced87-8897-4693-b6ca-31623a22f8fd
     ```
3. Go to **Admin → Event Control**, verify all readiness checks are `PASS`, and click **Prepare Event** (`DRAFT → READY`).

## 4. Competition Operation (60 Minutes)
1. 5 minutes before start, ping `https://cryptix-api.onrender.com/api/v1/health/ready` to ensure Render Free and Neon are warm.
2. Click **Start Competition** (`READY → LIVE`).
3. Monitor **Admin → Overview**, **Submissions**, and **Leaderboard**. Use **Pause Competition** / **Resume Competition** if an external interruption occurs (authoritative timer automatically excludes paused duration).
4. After 60 minutes (or when all teams finish), click **End Competition** → **Finalize Results** → **Publish Results**, and export official CSVs from **Admin → Exports**.

## 5. Troubleshooting & Emergency Recovery
- **Participant forgot password**: **Admin → Teams → Reset Pass** on that member (revokes old sessions immediately).
- **Render Free cold start**: Hit `https://cryptix-api.onrender.com/api/v1/health/live` and wait ~30–45s.
- **Neon outage**: Enable Emergency Maintenance in **Admin**, dump/restore latest backup to `RECOVERY_DATABASE_URL`, switch `DATABASE_URL` in Render, and disable Maintenance.
