# CRYPTIX — Connection Stall Root Cause Report

## 1. Baseline Failure (`1d07a98`, 15-min 150-device test)
- **Observed:** `8,940` reads OK, `300` read errors (`3.25%`) occurring as two `~150`-connection stalls (Minutes 7–8 and Minutes 11–12, `max = 146.9s`), while `150/150` submissions succeeded and Render never restarted (`uptimeSeconds = 2552`).

## 2. Root Cause
- Node.js's default `http.Server.keepAliveTimeout` is **`5,000 ms`**, which is shorter than Render/Cloudflare reverse-proxy idle keep-alive windows (~60s). Under sustained 150-device keep-alive reuse, sockets closed by Node at 5s raced with proxy reuse, triggering connection stalls/resets.

## 3. Resolution & Verification (`bbe8da2`)
- Set `httpServer.keepAliveTimeout = 65_000` and `httpServer.headersTimeout = 66_000` in [main.ts](file:///c:/Users/DIVYANK%20BHARDWAJ/Desktop/Projects/CRYPTIX/CRYPTIX/apps/api/src/main.ts).
- **Re-test Result (identical 15-min 150-device workload):** **`11,179 / 11,179` reads OK (`0` errors, `0.00%`)**, `readP95 = 559.2 ms` (down from `1,530.6 ms`), `readMax = 4,118.8 ms` (down from `146,911.7 ms`). The stalls were **completely eliminated**.
