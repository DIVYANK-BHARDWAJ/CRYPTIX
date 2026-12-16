# CRYPTIX — Consolidated Gameplay State Report

- **Endpoint:** `GET /api/v1/clues/state` ([clues.controller.ts](file:///c:/Users/DIVYANK%20BHARDWAJ/Desktop/Projects/CRYPTIX/CRYPTIX/apps/api/src/clues/clues.controller.ts))
- **Frontend Hook:** `useGameplayState` ([use-gameplay.ts](file:///c:/Users/DIVYANK%20BHARDWAJ/Desktop/Projects/CRYPTIX/CRYPTIX/apps/web/src/hooks/use-gameplay.ts)) wired into [InvestigationWorkspacePage.tsx](file:///c:/Users/DIVYANK%20BHARDWAJ/Desktop/Projects/CRYPTIX/CRYPTIX/apps/web/src/pages/InvestigationWorkspacePage.tsx).
- **Payload:** Lightweight JSON (`state`, `eventRevision`, `teamRevision`, `notebookRevision`, `currentClueOrder`, `team`, `timing`) — zero full clue prompts, answer schemas, or evidence lists transferred during steady-state polling.
- **Traffic Reduction:**
  - Baseline (`331fb02`): `~30 req/min/device`
  - Phase 08 (`42aeb57`): `~13 req/min/device`
  - Phase 08.1 (`1d07a98`): **`~5 req/min/device`** (**-83% vs baseline**)
- **Result:** Steady-state `readP95` remained **`274–378 ms`** from `75` to `200` concurrent individual devices.
