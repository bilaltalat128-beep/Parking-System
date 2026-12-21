/**
 * Build-time downloader for City of Vienna Open Government Data (WFS).
 * Source: https://data.wien.gv.at/daten/geo?service=WFS&version=1.1.0&request=GetCapabilities
 * Attribution: Datenquelle: Stadt Wien – data.wien.gv.at (CC BY 4.0)
 *
 * Uses node:https (HTTP/1.1) because Node's undici HTTP/2 client hits
 * ERR_HTTP2_TOO_MANY_INVALID_FRAMES against data.wien.gv.at.
 *
 * Run with: node scripts/fetch-wfs.mjs
 */

import fs from 'node:fs/promises';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'data', 'wfs');

const WFS_BASE = 'https://data.wien.gv.at/daten/geo';
const CAPABILITIES_URL = `${WFS_BASE}?service=WFS&version=1.1.0&request=GetCapabilities`;

function httpGetText(url, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'ParkNearVienna/0.1 (build-time OGD downloader)',
          Accept: 'application/json, application/xml, text/xml, */*',
        },
      },
      (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          if (redirectsLeft <= 0) {
            reject(new Error(`Too many redirects for ${url}`));
            return;
          }
          const nextUrl = new URL(res.headers.location, url).toString();
          res.resume();
          httpGetText(nextUrl, redirectsLeft - 1).then(resolve, reject);
          return;
        }
        if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          reject(new Error(`HTTP ${res.statusCode} for ${url}`));
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    req.setTimeout(30000, () => {
      req.destroy(new Error(`Timeout fetching ${url}`));
    });
  });
}

function extractParkingLayers(xml) {
  const layers = [];
  const blockRegex = /<(?:\w+:)?FeatureType\b[^>]*>([\s\S]*?)<\/(?:\w+:)?FeatureType>/g;
  let match;
  while ((match = blockRegex.exec(xml)) !== null) {
    const block = match[1];
    const nameMatch = block.match(/<(?:\w+:)?Name>([^<]+)<\/(?:\w+:)?Name>/);
    const titleMatch = block.match(/<(?:\w+:)?Title>([^<]+)<\/(?:\w+:)?Title>/);
    const abstractMatch = block.match(/<(?:\w+:)?Abstract>([^<]*)<\/(?:\w+:)?Abstract>/);
    const name = nameMatch?.[1]?.trim() ?? '';
    const title = titleMatch?.[1]?.trim() ?? '';
    const abstract = abstractMatch?.[1]?.trim() ?? '';
    if (/park|garage|anrain|stellplatz|kfz/i.test(`${name} ${title}`)) {
      layers.push({ name, title, abstract });
    }
  }
  return layers;
}

async function fetchLayerGeoJson(typeName) {
  const url = `${WFS_BASE}?service=WFS&version=1.1.0&request=GetFeature&typeName=${encodeURIComponent(
    typeName,
  )}&outputFormat=json&srsName=EPSG:4326`;
  const text = await httpGetText(url);
  const data = JSON.parse(text);
  if (!data || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
    throw new Error(`Unexpected WFS payload for ${typeName}`);
  }
  return data;
}

function sampleFirstCoord(geometry) {
  if (!geometry) return null;
  let c = geometry.coordinates;
  while (Array.isArray(c) && Array.isArray(c[0])) {
    c = c[0];
  }
  return Array.isArray(c) && typeof c[0] === 'number' ? c : null;
}

function assertWgs84(fc, name) {
  for (const f of fc.features) {
    const c = sampleFirstCoord(f.geometry);
    if (c) {
      const [lng, lat] = c;
      if (lng < 15 || lng > 18 || lat < 47 || lat > 49) {
        throw new Error(
          `${name} coordinates [${lng}, ${lat}] do not look like WGS84 EPSG:4326 for Vienna`,
        );
      }
      return;
    }
  }
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  console.log('Fetching WFS GetCapabilities from data.wien.gv.at...');
  const xml = await httpGetText(CAPABILITIES_URL);
  const parkingLayers = extractParkingLayers(xml);
  console.log(
    'Parking-related WFS layers found:',
    parkingLayers.map((l) => `${l.name} (${l.title})`),
  );

  await fs.writeFile(
    path.join(OUT_DIR, 'capabilities-parking.json'),
    JSON.stringify({ fetchedAt: new Date().toISOString(), layers: parkingLayers }, null, 2),
    'utf8',
  );

  const targets = [
    { typeName: 'ogdwien:KURZPARKZONEOGD', file: 'kurzparkzonen.geojson', required: true },
    { typeName: 'ogdwien:KURZPARKSTREIFENOGD', file: 'kurzparkstreifen.geojson', required: true },
    { typeName: 'ogdwien:GARAGENOGD', file: 'garagen.geojson', required: true },
  ];

  // Check if any resident/Anrainer or Park&Ride layer exists in capabilities
  for (const l of parkingLayers) {
    if (
      /anrain|bewohner|resident|parkpickerl|park.*ride|behindert/i.test(`${l.name} ${l.title}`) &&
      !targets.some((t) => t.typeName === l.name)
    ) {
      const safeFile = `${l.name.replace(/^[^:]+:/, '').toLowerCase()}.geojson`;
      targets.push({ typeName: l.name, file: safeFile, required: false });
    }
  }

  const manifest = {
    fetchedAt: new Date().toISOString(),
    source: WFS_BASE,
    attribution: 'Datenquelle: Stadt Wien – data.wien.gv.at',
    discoveredParkingLayers: parkingLayers,
    layers: {},
  };

  for (const t of targets) {
    console.log(`Downloading ${t.typeName}...`);
    try {
      const fc = await fetchLayerGeoJson(t.typeName);
      assertWgs84(fc, t.typeName);
      await fs.writeFile(path.join(OUT_DIR, t.file), JSON.stringify(fc), 'utf8');
      manifest.layers[t.typeName] = {
        file: t.file,
        featureCount: fc.features.length,
        sampleProperties: fc.features[0]?.properties ?? null,
      };
      console.log(`  Saved ${fc.features.length} features to ${t.file}`);
    } catch (err) {
      if (t.required) throw err;
      console.warn(`  Optional layer ${t.typeName} failed: ${err.message}`);
    }
  }

  await fs.writeFile(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
