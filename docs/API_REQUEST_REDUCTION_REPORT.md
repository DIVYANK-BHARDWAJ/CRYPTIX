# CRYPTIX — API Request Reduction Report

| Hook / Endpoint | Before (`331fb02`) | After (`42aeb57`) | Reduction |
|---|---:|---:|---:|
| `useCurrentClue` (`/clues/current`) | 4s active / 10s hidden | 10s active / 25s hidden (`refetchOnWindowFocus: false`) | -60% |
| `useTeamProgress` (`/teams/me/progress`) | 10s active | 20s active (`refetchOnWindowFocus: false`) | -50% |
| `useEventStatus` (`/event/status`) | 3.5s lobby / 12s live | 5s lobby / 15s live / 30s hidden | -20% to -30% |
| `useRegistrationStatus` & `useTeamRoster` | 15s | 30s (`refetchOnWindowFocus: false`) | -50% |
| Evidence URL Signing | 4 requests / clue | 1 batch request (`/clues/current/resources/download-all`) | -75% |
| **Total Steady-State Polling** | **~30 req/min/device** | **~13 req/min/device** | **-57%** |
