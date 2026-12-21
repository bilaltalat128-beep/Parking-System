/**
 * Copies verified Vienna WFS layers from the antigravity branch worktree
 * and writes compact map files plus searchable places.
 * Uses only Node standard library. Does not invent prices or size limits.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = "C:/Users/bilal/source/ParkNear-Vienna/data/wfs";
const outDir = path.join(root, "public/data/wfs");
const catalogPath = path.join(root, "data/map_layers.json");
const placesPath = path.join(root, "data/places.wfs.json");

const SOURCE_URL = "https://data.wien.gv.at/daten/geo";
const LAST_VERIFIED = "2026-12-10";

function roundCoord(value) {
  return Math.round(value * 1e5) / 1e5;
}

function roundCoords(coords) {
  if (typeof coords[0] === "number") {
    return [roundCoord(coords[0]), roundCoord(coords[1])];
  }
  return coords.map(roundCoords);
}

function flattenCoords(coords, out = []) {
  if (typeof coords[0] === "number") {
    out.push(coords);
    return out;
  }
  for (const child of coords) flattenCoords(child, out);
  return out;
}

function representativePoint(geometry) {
  const points = flattenCoords(geometry.coordinates);
  if (points.length === 0) return null;
  const mid = points[Math.floor(points.length / 2)];
  return { lng: mid[0], lat: mid[1] };
}

function compactCollection(fc, pick) {
  return {
    type: "FeatureCollection",
    features: (fc.features ?? [])
      .filter((feature) => feature?.geometry)
      .map((feature) => ({
        type: "Feature",
        properties: pick(feature.properties ?? {}),
        geometry: {
          type: feature.geometry.type,
          coordinates: roundCoords(feature.geometry.coordinates),
        },
      })),
  };
}

function classifyTariff(zeitraum, dauer) {
  const time = String(zeitraum ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const stay = String(dauer ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (
    /^Mo\.-Fr\. \(werkt\.\) v\. ?9-22 ?(?:Uhr|h)$/i.test(time) &&
    /^2 ?h$/i.test(stay)
  ) {
    return "city_wide_short_term";
  }
  if (
    /^Mo\.-Fr\. \((?:werkt\.|w\.)\) v\. ?8-18 ?(?:Uhr|h) ?[;,]\s*Sa\. \((?:werkt\.|w\.)\) v\. ?8-12 ?(?:Uhr|h)$/i.test(
      time,
    ) &&
    /^1,5 ?h$/i.test(stay)
  ) {
    return "shopping_street";
  }
  return "unknown";
}

function parseDistrict(text) {
  const match = String(text ?? "").match(/^(\d{1,2})\b/);
  if (!match) return null;
  const value = Number(match[1]);
  return value >= 1 && value <= 23 ? value : null;
}

function parseDistrictFromException(text) {
  const match = String(text ?? "").match(/(\d{1,2})\.\s*Bezirk/i);
  if (!match) return null;
  const value = Number(match[1]);
  return value >= 1 && value <= 23 ? value : null;
}

function basePlace(fields) {
  return {
    capacity: null,
    max_height_m: null,
    max_width_m: null,
    max_length_m: null,
    allowed_classes: null,
    ev_only: null,
    ev_connectors: null,
    disabled_only: null,
    resident_only: null,
    payment_methods: null,
    source_url: SOURCE_URL,
    last_verified: LAST_VERIFIED,
    demo: false,
    ...fields,
  };
}

function main() {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(sourceRoot, "manifest.json"), "utf8"),
  );
  if (manifest.source !== SOURCE_URL) {
    throw new Error("WFS manifest source_url is missing or unexpected");
  }
  if (!String(manifest.fetchedAt ?? "").startsWith(LAST_VERIFIED)) {
    throw new Error("WFS manifest last_verified date is missing or unexpected");
  }

  fs.mkdirSync(outDir, { recursive: true });

  const layers = [
    {
      id: "zones",
      file: "kurzparkzonen.geojson",
      out: "kurzparkzonen.geojson",
      pick: (p) => ({
        BEZIRK: p.BEZIRK ?? null,
        ZEITRAUM: p.ZEITRAUM ?? null,
        DAUER: p.DAUER ?? null,
        WEBLINK2: p.WEBLINK2 ?? null,
      }),
    },
    {
      id: "kerbs",
      file: "kurzparkstreifen.geojson",
      out: "kurzparkstreifen.geojson",
      pick: (p) => ({
        BEZIRK: p.BEZIRK ?? null,
        STRNAM: p.STRNAM ?? null,
        GELTUNGSBEREICH: p.GELTUNGSBEREICH
          ? String(p.GELTUNGSBEREICH).trim()
          : null,
        ZEITRAUM: p.ZEITRAUM ?? null,
        DAUER: p.DAUER ?? null,
      }),
    },
    {
      id: "resident_bays",
      file: "parkenanrainerogd.geojson",
      out: "anrainer.geojson",
      pick: (p) => ({
        ADRESSE: p.ADRESSE ?? null,
        AUSNAHME_TXT: p.AUSNAHME_TXT ?? null,
        STELLPL_ANZ: p.STELLPL_ANZ ?? null,
        WEITERE_INF: p.WEITERE_INF ?? null,
      }),
    },
    {
      id: "disabled_bays",
      file: "behindertenparkplatzogd.geojson",
      out: "behindertenparkplatz.geojson",
      pick: (p) => ({
        STRNAM: p.STRNAM ?? null,
        ZEITRAUM: p.ZEITRAUM ?? null,
        STELLPL_ANZ: p.STELLPL_ANZ ?? null,
        BESCHREIBUNG: p.BESCHREIBUNG ?? null,
        WEBLINK2: p.WEBLINK2 ?? null,
        BEZIRK: p.BEZIRK ?? null,
        KATEGORIE_TXT: p.KATEGORIE_TXT ?? null,
      }),
    },
    {
      id: "garages",
      file: "garagen.geojson",
      out: "garagen.geojson",
      pick: (p) => ({
        GARAGE_ID: p.GARAGE_ID ?? null,
        BEZEICHNUNG: p.BEZEICHNUNG ?? null,
        ADRESSE: p.ADRESSE ?? null,
        WEBLINK_WK_DE: p.WEBLINK_WK_DE ?? null,
        PARK_AND_RIDE: p.PARK_AND_RIDE ?? null,
        BEHINDERTENPARKPL: p.BEHINDERTENPARKPL ?? null,
      }),
    },
  ];

  const catalog = {
    source_url: SOURCE_URL,
    last_verified: LAST_VERIFIED,
    attribution: "Datenquelle: Stadt Wien – data.wien.gv.at",
    note: "Real layers are used only because the WFS manifest has a source URL and a fetch date used as last_verified. Missing fields stay unknown. No prices or size limits are added.",
    layers: {},
  };

  const places = [];

  for (const layer of layers) {
    const raw = JSON.parse(
      fs.readFileSync(path.join(sourceRoot, layer.file), "utf8"),
    );
    const compact = compactCollection(raw, layer.pick);
    fs.writeFileSync(
      path.join(outDir, layer.out),
      JSON.stringify(compact),
    );
    catalog.layers[layer.id] = {
      id: layer.id,
      source_url: SOURCE_URL,
      last_verified: LAST_VERIFIED,
      file: `/data/wfs/${layer.out}`,
      feature_count: compact.features.length,
    };

    compact.features.forEach((feature, index) => {
      const point = representativePoint(feature.geometry);
      if (!point) return;
      const props = feature.properties;
      if (layer.id === "zones") {
        return;
      }
      if (layer.id === "kerbs") {
        places.push(
          basePlace({
            id: `wfs-kerb-${index}`,
            name: props.STRNAM
              ? `${props.STRNAM}${props.GELTUNGSBEREICH ? ` ${props.GELTUNGSBEREICH}` : ""}`
              : `Kerb ${index + 1}`,
            type: "shopping_street_kerb",
            lat: point.lat,
            lng: point.lng,
            resident_district: props.BEZIRK ?? null,
            tariff_type: classifyTariff(props.ZEITRAUM, props.DAUER),
            tariff_details: {
              zeitraum: props.ZEITRAUM ?? null,
              dauer: props.DAUER ?? null,
            },
            payment_methods: ["paper_voucher", "handyparken"],
            resident_only: false,
            disabled_only: false,
            ev_only: null,
          }),
        );
      } else if (layer.id === "resident_bays") {
        places.push(
          basePlace({
            id: `wfs-resident-${index}`,
            name: props.ADRESSE ?? `Resident bay ${index + 1}`,
            type: "resident_bay",
            lat: point.lat,
            lng: point.lng,
            capacity: props.STELLPL_ANZ ?? null,
            resident_only: true,
            resident_district:
              parseDistrict(props.ADRESSE) ??
              parseDistrictFromException(props.AUSNAHME_TXT),
            disabled_only: null,
            ev_only: null,
            tariff_type: "resident_only",
            tariff_details: {
              exception: props.AUSNAHME_TXT ?? null,
            },
            payment_methods: [],
          }),
        );
      } else if (layer.id === "disabled_bays") {
        places.push(
          basePlace({
            id: `wfs-disabled-${index}`,
            name: props.STRNAM
              ? `${props.STRNAM} disabled bay`
              : `Disabled bay ${index + 1}`,
            type: "disabled_bay",
            lat: point.lat,
            lng: point.lng,
            capacity: props.STELLPL_ANZ ?? null,
            resident_district: props.BEZIRK ?? null,
            disabled_only: true,
            resident_only: null,
            ev_only: null,
            tariff_type: props.ZEITRAUM ? "unknown" : "unknown",
            tariff_details: {
              zeitraum: props.ZEITRAUM ?? null,
              category: props.KATEGORIE_TXT ?? null,
            },
            payment_methods: null,
          }),
        );
      } else if (layer.id === "garages") {
        const isParkRide = props.PARK_AND_RIDE === "J" || props.PARK_AND_RIDE === "Y";
        places.push(
          basePlace({
            id: `wfs-garage-${props.GARAGE_ID ?? index}`,
            name: props.BEZEICHNUNG ?? `Garage ${index + 1}`,
            type: isParkRide ? "park_and_ride" : "garage",
            lat: point.lat,
            lng: point.lng,
            disabled_only:
              props.BEHINDERTENPARKPL === "J" || props.BEHINDERTENPARKPL === "Y"
                ? true
                : props.BEHINDERTENPARKPL === "N"
                  ? false
                  : null,
            resident_only: null,
            ev_only: null,
            tariff_type: "unknown",
            tariff_details: {
              note: "Garage prices are not in the WFS layer.",
            },
            payment_methods: null,
            source_url: props.WEBLINK_WK_DE || SOURCE_URL,
          }),
        );
      }
    });
  }

  const placesFile = {
    source_url: SOURCE_URL,
    last_verified: LAST_VERIFIED,
    attribution: catalog.attribution,
    places,
  };
  fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2));
  fs.writeFileSync(placesPath, JSON.stringify(placesFile, null, 2));
  fs.writeFileSync(
    path.join(root, "public/data/map_layers.json"),
    JSON.stringify(catalog),
  );
  fs.writeFileSync(
    path.join(root, "public/data/places.wfs.json"),
    JSON.stringify(placesFile),
  );
  console.log(`Wrote ${places.length} real places and ${layers.length} layers`);
}

main();
