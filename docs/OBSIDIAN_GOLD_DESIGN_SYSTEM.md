# CRYPTIX — Obsidian Gold Design System

## 1. Color Palette
- **Primary Backgrounds (~70% Black / ~15% Graphite)**:
  - Absolute Black: `#000000`
  - Obsidian Black: `#080808`
  - Carbon Black: `#111111`
  - Elevated Graphite: `#1B1B1B`
  - Gunmetal Surface: `#242424`
- **Brand Accents (~10% Gold)**:
  - Imperial Gold: `#E5B94E`
  - Champagne Gold: `#F5D78E`
  - Deep Gold: `#C99A32`
  - Antique Bronze: `#8C692D`
  - Muted Gold Border: `#40351F`
- **Typography & Borders (~5% Semantic/Neutral)**:
  - Primary Ivory: `#F4F1E8`
  - Secondary Silver: `#A5A5A5`
  - Muted Text: `#858585`
  - Dark Text on Gold: `#080808`
  - Success Emerald: `#39C98A`
  - Warning Amber: `#F0A93B`
  - Critical Red: `#E05252`
  - Information Blue: `#6D9EEB`
  - Neutral Border: `#30343B`

## 2. Typography & Asset Licensing
- **Display / Headings**: `Space Grotesk Variable` (`@fontsource-variable/space-grotesk`, SIL OFL 1.1, self-hosted WOFF2)
- **Body / UI**: `Inter Variable` (`@fontsource-variable/inter`, SIL OFL 1.1, self-hosted WOFF2)
- **Technical / Timers / IDs**: System monospace stack with `font-variant-numeric: tabular-nums`
- **Brand Mark**: Original geometric SVG octagonal keyhole + `C` insignia (`CryptixLogo` & `apps/web/public/favicon.svg`, ₹0 self-owned).

## 3. Tokens & Motion
All tokens are centralized in `apps/web/src/styles/tokens.css` and `apps/web/src/styles/index.css`, with `prefers-reduced-motion` support and 150–200ms opacity/color transitions.
