# ParkNear Vienna (prototype)

This is a beginner prototype. It helps a driver check demo parking places near Vienna landmarks.

The map and list use **DEMO DATA**. Street-zone times and voucher prices come from the sources in `data/rules.json`.

## What you need

- Node.js
- npm

## Install

```bash
npm install
```

## Run the app

```bash
npm run dev
```

Open the local address shown in the terminal (usually `http://localhost:5173`).

## Run the tests

```bash
npm test
```

All tests must pass.

## Project folders

- `data/` — places, rules, ranking weights, landmarks, vehicle presets
- `src/fee/` — fee calculation
- `src/matching/` — vehicle matching and ranking
- `src/i18n/` — English and German UI text
- `tests/` — unit tests

## Important limits

- Demo places are fictional and labelled **DEMO DATA**.
- Real map layers come from Vienna open geodata when `source_url` and `last_verified` are present. Missing prices, limits, or hours are shown as unknown.
- Use the Free / Paid / Forbidden filter to search by fee status for the chosen arrival time and stay. Unknown is never shown as free.
- Public holidays are **not** treated as free.
- A missing size limit is **unknown**. Unknown never means that a vehicle fits.
- Public holidays are **not** applied. The holiday list is marked `[VERIFY]`.
- Motorcycle and electric street fees, disabled-permit fees, voucher combinations, Handyparken billing, and Park and Ride prices are marked `[VERIFY]`.
- Street signs are legally decisive. Rules may change.

## Map

The map uses MapLibre GL and OpenStreetMap tiles. If the tiles cannot load, the app falls back to the list.
