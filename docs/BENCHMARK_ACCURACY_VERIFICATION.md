# CRYPTIX — Benchmark Accuracy Verification

1. **200-Device 3-Min Screening (`3,087` reads):**
   - `400` initial mount reads (`2` per user: `/clues/current` + `/teams/me/progress`) + `2,687` steady-state `/clues/state` polls (`~13.4` polls/user over 3 min at `11.5–12.8s` interval) = `3,087` (`~5.14 req/min/device`).
2. **150-Device 15-Min Endurance (`11,179` reads on `bbe8da2`):**
   - `300` initial mount reads + `10,879` steady-state `/clues/state` polls (`~72.5` polls/user over 15 min at `11.5–12.8s` interval) = `11,179` (`~4.97 req/min/device`).
   - *(Note: Phase 08.1's `9,240` reads on `1d07a98` was lower than `11,179` precisely because the two 146s stalls blocked ~2.5 minutes of polling across all 150 workers.)*
3. **Independent Sessions:** Every virtual user uses its own `Team`, `TeamMember`, `Session` row, session cookie, CSRF token, and staggered start offset.
