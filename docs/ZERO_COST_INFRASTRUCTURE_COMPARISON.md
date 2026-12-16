# CRYPTIX — Zero-Cost Infrastructure Comparison

| Provider | Free Plan Specs | Card Required? | Sleep / Idle | Regional Fit (Neon `ap-southeast-1`) | Verdict for CRYPTIX (₹0) |
|---|---|---|---|---|---|
| **Render Free** (Active) | 0.1 vCPU, 512 MB RAM, 750h/mo workspace pool, 5 GB egress | No | Spins down after 15 min idle (~60s cold start) | US/SG | **Selected** (supports up to 100 sustained devices post-Phase 08) |
| **Koyeb Free** | 0.1 vCPU, 512 MB RAM, 1 service/org | No | Scales to zero after 1h idle | Frankfurt / Washington D.C. only | Higher cross-region latency to Neon `ap-southeast-1` |
| **Railway Free** | $1/mo credit after 30-day $5 trial; 0.5 GB RAM, shared vCPU | No | Sleeps when idle; pauses if $1 exceeded | US/EU/SG | Credit cap ($1/mo) risks mid-event pause under sustained load |
| **Fly.io** | 3 shared-1x 256 MB VMs ($5/mo credit) | **Yes** (only 7-day $1 without card) | Auto-stop configurable | Multi-region | **Excluded** (card required for permanent free allowance) |
