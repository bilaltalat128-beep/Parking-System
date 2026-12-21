/**
 * Compacts downloaded Vienna WFS GeoJSON files from data/wfs/ into public/data/wfs/
 * for fast PWA loading and MapLibre rendering (rounds coords to 5 decimal places ~1.1m
 * and strips unused database metadata fields).
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'data', 'wfs');
const OUT_DIR = path.join(ROOT, 'public', 'data', 'wfs');

function roundCoords(coords) {
  if (typeof coords[0] === 'number') {
    return [Math.round(coords[0] * 1e5) / 1e5, Math.round(coords[1] * 1e5) / 1e5];
  }
  return coords.map(roundCoords);
}

function slimFeatures(fc, pickProps) {
  return {
    type: 'FeatureCollection',
    features: fc.features
      .filter((f) => f && f.geometry)
      .map((f) => ({
        type: 'Feature',
        properties: pickProps(f.properties ?? {}),
        geometry: {
          type: f.geometry.type,
          coordinates: roundCoords(f.geometry.coordinates),
        },
      })),
  };
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const jobs = [
    {
      inFile: 'kurzparkzonen.geojson',
      outFile: 'kurzparkzonen.geojson',
      pick: (p) => ({
        BEZIRK: p.BEZIRK ?? null,
        ZEITRAUM: p.ZEITRAUM ?? null,
        DAUER: p.DAUER ?? null,
        WEBLINK2: p.WEBLINK2 ?? null,
      }),
    },
    {
      inFile: 'kurzparkstreifen.geojson',
      outFile: 'kurzparkstreifen.geojson',
      pick: (p) => ({
        BEZIRK: p.BEZIRK ?? null,
        STRNAM: p.STRNAM ?? null,
        GELTUNGSBEREICH: p.GELTUNGSBEREICH ? String(p.GELTUNGSBEREICH).trim() : null,
        ZEITRAUM: p.ZEITRAUM ?? null,
        DAUER: p.DAUER ?? null,
      }),
    },
    {
      inFile: 'parkenanrainerogd.geojson',
      outFile: 'anrainer.geojson',
      pick: (p) => ({
        ADRESSE: p.ADRESSE ?? null,
        AUSNAHME_TXT: p.AUSNAHME_TXT ?? null,
        STELLPL_ANZ: p.STELLPL_ANZ ?? null,
        WEITERE_INF: p.WEITERE_INF ?? null,
      }),
    },
    {
      inFile: 'garagen.geojson',
      outFile: 'garagen.geojson',
      pick: (p) => ({
        GARAGE_ID: p.GARAGE_ID ?? null,
        BETREIBER: p.BETREIBER ?? null,
        BEZEICHNUNG: p.BEZEICHNUNG ?? null,
        PLZ: p.PLZ ?? null,
        ORT: p.ORT ?? null,
        ADRESSE: p.ADRESSE ?? null,
        WEBLINK_BETR_DE: p.WEBLINK_BETR_DE ?? null,
        WEBLINK_BETR_EN: p.WEBLINK_BETR_EN ?? null,
        WEBLINK_WK_DE: p.WEBLINK_WK_DE ?? null,
        WEBLINK_WK_EN: p.WEBLINK_WK_EN ?? null,
        PARK_AND_RIDE: p.PARK_AND_RIDE ?? 'N',
        BEHINDERTENPARKPL: p.BEHINDERTENPARKPL ?? 'N',
      }),
    },
  ];

  for (const job of jobs) {
    const raw = JSON.parse(await fs.readFile(path.join(SRC_DIR, job.inFile), 'utf8'));
    const slim = slimFeatures(raw, job.pick);
    const outPath = path.join(OUT_DIR, job.outFile);
    await fs.writeFile(outPath, JSON.stringify(slim), 'utf8');
    const stat = await fs.stat(outPath);
    console.log(`${job.outFile}: ${slim.features.length} features (${Math.round(stat.size / 1024)} KB)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
