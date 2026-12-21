# ParkNear Vienna

Mobile-first PWA helping visitors to Vienna answer:
1. **Can I legally park here?** (Citywide short-term zones, shopping streets, resident-only bays, or unverified/outside zones)
2. **What will it cost and for how long?** (2026 tariffs in `Europe/Vienna` time, public holidays, DST-safe)
3. **How do I pay?** (Explaining that Vienna has no street parking meters)
4. **Where is the nearest garage or Park & Ride?**

## Commands

```bash
npm install
npm test              # Run Vitest rules, fee, and WFS geospatial tests
npm run dev           # Start local Vite dev server
npm run build         # Type-check and build production bundle into dist/
npm run fetch:geodata # Re-download Vienna OGD WFS layers into data/wfs/
npm run prepare:geodata # Compact WFS GeoJSON into public/data/wfs/
```

## Data & Correctness

- All rules, tariffs, and verification metadata live in [`data/rules.json`](data/rules.json) and are validated with Zod (`src/rules/schema.ts`).
- Geodata is pre-downloaded at build time from Vienna Open Government Data (`data.wien.gv.at`, CC BY 4.0) — no live calls to city servers from the browser.
- Street signs on site are always legally decisive. Any unverified item is marked `[VERIFY]` and never presented as guaranteed fact.
