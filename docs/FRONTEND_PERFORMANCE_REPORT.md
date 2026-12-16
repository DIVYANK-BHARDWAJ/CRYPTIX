# CRYPTIX — Frontend Performance Report

## 1. Bundle Size Comparison
- **Phase 06.1 Baseline**:
  - Main JS chunk: `353.15 kB` uncompressed (`107.68 kB` gzip)
  - CSS bundle: `29.63 kB` uncompressed (`6.09 kB` gzip)
- **Obsidian Gold Redesigned Build**:
  - Main JS chunk: `358.86 kB` uncompressed (`109.12 kB` gzip) — `+1.44 kB` gzip (`+1.3%`)
  - CSS bundle: `35.05 kB` uncompressed (`7.17 kB` gzip)
  - Self-hosted Latin WOFF2 fonts: `22.29 kB` (`Space Grotesk`) + `48.37 kB` (`Inter`) = `70.66 kB` total, zero external network font requests.
  - Admin routes remain code-split into 13 lazy chunks (`1.56 kB`–`10.46 kB`).

## 2. Preserved Runtime Optimizations
- Visibility-aware polling with jitter (`use-gameplay.ts`), `BroadcastChannel` multi-tab sync, client-side monotonic timer (`CompetitionTimer`), and zero added API requests or polling endpoints.
- **Laboratory vs Field Note**: Bundle sizes and local request behavior are measured; real-world field CWV (LCP/INP/CLS) and 120-minute 500-user endurance remain pending cloud staging provisioning.
