# Project: ParkNear Vienna – parking guide for visitors

> Rules verified against city and secondary sources on 10 Dec 2026. Anything marked **[VERIFY]** is NOT confirmed. Do not present it to users as fact.

## 1. Goal

A mobile-first web app (PWA) that tells a visitor to Vienna, for a given place, arrival time, and planned stay:

1. Whether parking there is paid or free, and whether it is allowed at all.
2. The maximum stay and the exact fee.
3. How to pay (there are no street meters in Vienna).
4. The nearest garage or Park & Ride alternative.

Non-goals for v1: live street-space availability, user accounts, payments, reservations.

## 2. Hard rule about correctness

- Never hard-code facts inside UI or logic code. All rules and tariffs live in `data/rules.json`.
- Every rule record has: `id`, `value`, `valid_from`, `source_url`, `last_verified`.
- The UI shows "Rules as of <last_verified>" and a notice that street signs are legally decisive.
- If the location is outside known data or a rule is marked unverified, show "Unknown – check the signs" and never a confident price.
- Do not invent data. If something is missing, add a TODO and an issue note instead of guessing.

## 3. Verified Vienna rules (seed data for `rules.json`)

**City-wide short-term parking zone**
- Applies to almost all of Vienna, all districts, since March 2022.
- Paid: Monday–Friday (working days), 09:00–22:00. Free outside these hours, on public holidays, Saturdays, and Sundays.
- Maximum stay: 2 hours.
- Source: https://www.wien.info/de/reiseinfos/anreise/parken-354916

**Shopping streets (exception, signposted individually)**
- Paid: Monday–Friday 08:00–18:00 and Saturday 08:00–12:00. Maximum stay: 1.5 hours.
- Source: https://www.wko.at/wien/verkehr-betriebsstandort/flaechendeckende-kurzparkzone

**Resident-only bays**
- A ban on parking without a resident permit applies even on weekends and even with a valid voucher.
- Source: https://www.wien.info/de/reiseinfos/anreise/parken-354916

**Fees (Parkschein tariff valid since 1 Jan 2026)**

| Duration | Fee |
|---|---|
| 15 min | free |
| 30 min | €1.70 |
| 60 min | €3.40 |
| 90 min | €5.10 |
| 120 min | €6.80 |

Source: https://www.wien.gv.at/verkehr/parken/kurzparkzonen/gebuehren/
Old vouchers (€1.30 per 30 min) expired 30 June 2026. Another website lists €4.10 for 90 min. This is a typo, so use the city's figure.

**Payment methods**
- No street parking meters. Paper vouchers must be bought beforehand (tobacconists, petrol stations, city cash desk), or pay digitally via Handyparken.
- A newer app, Parkster, launched in Vienna in 2026. **[VERIFY details]**

**Residents' permit (Parkpickerl)**
- €156 per year since 1 Jan 2026, residents only. Never recommend it to visitors.

**Park & Ride**
- One source lists €4.60 per day at stations such as Erdberg, Spittelau, Hütteldorf. **[VERIFY price and station list]**

**Not yet verified, must be researched before use**
- How Handyparken bills (per minute vs. blocks) and whether it has its own limits. **[VERIFY]**
- Whether the 2-hour maximum is counted only inside paid hours or across the whole stay. **[VERIFY]**
- Official list of Austrian public holidays used for Vienna fees, and the Vienna special cases around the Stadthalle and 22nd district exceptions. **[VERIFY]**

## 4. Data sources

- City of Vienna Open Government Data, WFS: https://data.wien.gv.at/daten/geo?service=WFS&version=1.1.0&request=GetCapabilities
  Find the layers for short-term parking zones, shopping streets, and garages. Credit: "Datenquelle: Stadt Wien – data.wien.gv.at" (CC BY).
- Map tiles: OpenStreetMap via MapLibre GL. Respect the tile usage policy.
- Official tariff page as the ground truth for fees.

## 5. Architecture (keep it simple)

- TypeScript, React + Vite, PWA, mobile-first. No backend for v1.
- Modules:
  - `rules/` loads and validates `rules.json` (use zod).
  - `zones/` maps a lat/lng to a zone using the WFS geometry (point-in-polygon, e.g. turf.js). Pre-download the geodata into the repo at build time. No live calls to the city server from the browser.
  - `fee/` a pure function `calculate(location, arrival, durationMin) -> Result`.
  - `ui/` map, input form, result card with explanation of the rule ("Why this price?").

`Result` must include: `status` (`free | paid | forbidden | unknown`), `maxStayMin`, `feeEur`, `paidFrom`, `paidUntil`, `howToPay[]`, `rulesUsed[]` (rule ids and source URLs), `warnings[]`.

## 6. Fee logic

- Count only minutes that fall inside the paid window of the applicable zone.
- 15 paid minutes or fewer: free (free voucher).
- Otherwise: round paid minutes up to the next 30-minute block and charge €1.70 per block.
- If the requested stay exceeds the maximum stay, return a `warning` (and cap the displayed fee at the maximum).
- Resident-only bay: `forbidden` for non-residents, any time.
- Unknown zone or unverified rule: `unknown`.

## 7. Required unit tests (write these first, with Vitest)

Use Europe/Vienna time. All amounts in euros.

| Case | Expected |
|---|---|
| Tuesday 10:00, 60 min, normal zone | paid, 3.40 |
| Tuesday 10:00, 120 min, normal zone | paid, 6.80 |
| Tuesday 10:00, 15 min | free |
| Tuesday 10:00, 150 min | warning: exceeds 2h max |
| Tuesday 22:30, 60 min | free |
| Tuesday 08:30, 60 min | paid for 30 min inside window, 1.70 (assumption, mark **[VERIFY]**) |
| Saturday 11:00, normal zone | free |
| Saturday 10:00, shopping street, 90 min | paid, 5.10 |
| Saturday 10:00, shopping street, 120 min | warning: exceeds 1.5h max |
| Monday public holiday 10:00, normal zone | free |
| Any time, resident-only bay | forbidden |
| Location outside Vienna | unknown |

Also test the DST changeover weekends and midnight boundaries.

## 8. UI requirements

- Input: destination (search or map tap), arrival time (default now), duration (slider).
- Result card: big yes/no for "paid now?", the fee, the maximum stay, the "How to pay" steps, and a link to the official source.
- English first, German second. Plain language. Explain "no meters" prominently.
- Disclaimer: rules as of date, signs are legally decisive.
- Nearest garage / Park & Ride suggestion with price **only if verified**.

## 9. Milestones

1. Repo setup, `rules.json` schema, validation, tests for the fee function (all green).
2. Load WFS zone data, point-in-polygon lookup, tests with known addresses.
3. UI with map, form, and result card.
4. Garage and Park & Ride layer with verified prices.
5. Deploy, add the "report wrong info" link, and a monthly reminder to re-verify the rules against the official page.

## 10. Working rules for the agent

- Ask before adding any dependency not listed here.
- Show the plan before large changes.
- After each milestone, run the tests and summarize what is verified and what is still **[VERIFY]**.
- Never fabricate rule data or URLs.
