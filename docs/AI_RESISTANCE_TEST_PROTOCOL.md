# CRYPTIX — AI-Resistance & Fairness Testing Protocol

## 1. Zero-AI Runtime Policy
CRYPTIX makes **zero** external AI API calls during content generation or answer evaluation.

## 2. Structural Resistance Mechanisms
- Multi-document cross-referencing across 4 distinct files per case (PDF, XLSX, JSON, PNG)
- Team-specific deterministic answer vectors (`100%` unique vectors verified across 100 synthetic teams)
- Multi-field all-or-nothing evaluation (3–5 required findings per case; 40 total fields)
- Cross-case dependencies (Case 10 requires verified findings from Cases 01, 02, and 04)
- Document authority traps (executed vs unsigned drafts, superseded board resolutions, IST vs UTC offsets, NTP clock skew)

## 3. Manual Adversarial Testing Protocol (Organizer Use)
When organizers conduct optional manual pilot testing with external AI tools on a sample team variant:
1. Export one synthetic team's 40 evidence files to an isolated folder.
2. Record per-case:
   - First-attempt correctness (all required fields exact)
   - Missed hidden clues or authority rules
   - Incorrect assumptions (e.g., clock offset, IST/UTC, double-counting)
   - Number of corrections required
   - Total solving duration (target: 60-minute elimination round)
3. External AI benchmark results must never be fabricated if not executed.
