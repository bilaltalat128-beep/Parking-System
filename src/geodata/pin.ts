import { calculatePlaceFee } from "../fee/index.ts";
import { freeTimeWindows, type FreeWindowsResult } from "../fee/freeWindows.ts";
import { distanceMetres, matchVehicle } from "../matching/index.ts";
import type {
  FeeResult,
  MatchResult,
  Place,
  RulesData,
  VehicleProfile,
} from "../types.ts";
import { classifyTariff, pointInGeometry } from "./geo.ts";
import { layerIsUsable, type MapLayerCatalog } from "./load.ts";

export const PIN_HIT_METRES = 20;

type Geometry = { type: string; coordinates: unknown };

export type PinFeatureCollection = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    properties: Record<string, unknown> | null;
    geometry: Geometry;
  }[];
};

export type PinLayers = {
  zones: PinFeatureCollection | null;
  kerbs: PinFeatureCollection | null;
  resident: PinFeatureCollection | null;
  disabled: PinFeatureCollection | null;
  garages: PinFeatureCollection | null;
};

export type PinInspection = {
  place: Place;
  fee: FeeResult;
  match: MatchResult;
  windows: FreeWindowsResult;
};

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function flattenPoints(coords: unknown, out: [number, number][] = []): [number, number][] {
  if (!Array.isArray(coords) || coords.length === 0) return out;
  if (typeof coords[0] === "number" && typeof coords[1] === "number") {
    out.push([coords[0], coords[1]]);
    return out;
  }
  for (const item of coords) flattenPoints(item, out);
  return out;
}

function toLocalMetres(
  origin: { lat: number; lng: number },
  lng: number,
  lat: number,
): { x: number; y: number } {
  const metresPerDegLat = 111_320;
  const metresPerDegLng = 111_320 * Math.cos((origin.lat * Math.PI) / 180);
  return {
    x: (lng - origin.lng) * metresPerDegLng,
    y: (lat - origin.lat) * metresPerDegLat,
  };
}

function distanceToSegmentMetres(
  point: { lat: number; lng: number },
  start: [number, number],
  end: [number, number],
): number {
  const a = toLocalMetres(point, start[0], start[1]);
  const b = toLocalMetres(point, end[0], end[1]);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) {
    return Math.hypot(a.x, a.y);
  }
  const t = Math.max(0, Math.min(1, (-a.x * dx + -a.y * dy) / lengthSq));
  return Math.hypot(a.x + t * dx, a.y + t * dy);
}

function lineRings(geometry: Geometry): [number, number][][] {
  if (geometry.type === "LineString") {
    return [flattenPoints(geometry.coordinates)];
  }
  if (geometry.type === "MultiLineString" && Array.isArray(geometry.coordinates)) {
    return geometry.coordinates.map((line) => flattenPoints(line));
  }
  if (geometry.type === "Polygon" && Array.isArray(geometry.coordinates)) {
    return geometry.coordinates.map((ring) => flattenPoints(ring));
  }
  if (geometry.type === "MultiPolygon" && Array.isArray(geometry.coordinates)) {
    return geometry.coordinates.flatMap((polygon) =>
      Array.isArray(polygon) ? polygon.map((ring) => flattenPoints(ring)) : [],
    );
  }
  return [flattenPoints(geometry.coordinates)];
}

function distanceToGeometry(
  point: { lat: number; lng: number },
  geometry: Geometry,
): number {
  if (geometry.type === "Point") {
    const [lng, lat] = flattenPoints(geometry.coordinates)[0] ?? [];
    if (lng == null || lat == null) return Number.POSITIVE_INFINITY;
    return distanceMetres(point, { lat, lng });
  }
  const lines = lineRings(geometry);
  let best = Number.POSITIVE_INFINITY;
  for (const line of lines) {
    if (line.length === 1) {
      best = Math.min(
        best,
        distanceMetres(point, { lat: line[0][1], lng: line[0][0] }),
      );
    }
    for (let index = 1; index < line.length; index += 1) {
      best = Math.min(
        best,
        distanceToSegmentMetres(point, line[index - 1], line[index]),
      );
    }
  }
  return best;
}

function nearestFeature(
  point: { lat: number; lng: number },
  collection: PinFeatureCollection | null,
  maxMetres: number,
) {
  if (!collection) return null;
  let best: (typeof collection.features)[number] | null = null;
  let bestDistance = maxMetres;
  for (const feature of collection.features) {
    const distance = distanceToGeometry(point, feature.geometry);
    if (distance <= bestDistance) {
      best = feature;
      bestDistance = distance;
    }
  }
  return best;
}

function unknownPlace(point: { lat: number; lng: number }): Place {
  return {
    id: "map-pin",
    name: "Pinned location",
    type: "unknown",
    lat: point.lat,
    lng: point.lng,
    capacity: null,
    max_height_m: null,
    max_width_m: null,
    max_length_m: null,
    allowed_classes: null,
    ev_only: null,
    ev_connectors: null,
    disabled_only: null,
    resident_only: null,
    tariff_type: "unknown",
    tariff_details: {},
    payment_methods: null,
    source_url: null,
    last_verified: null,
    demo: false,
  };
}

function usableLayer(
  catalog: MapLayerCatalog,
  id: string,
): { source_url: string; last_verified: string } | null {
  const layer = catalog.layers[id];
  if (!layer || !layerIsUsable(layer) || !layer.source_url || !layer.last_verified) {
    return null;
  }
  return { source_url: layer.source_url, last_verified: layer.last_verified };
}

function districtFromAddress(address: string | null): number | null {
  const match = String(address ?? "").match(/^(\d+)/);
  return match ? Number(match[1]) : null;
}

export function placeAtPin(
  point: { lat: number; lng: number },
  layers: PinLayers,
  catalog: MapLayerCatalog,
): Place {
  const residentLayer = usableLayer(catalog, "resident_bays");
  const resident = residentLayer
    ? nearestFeature(point, layers.resident, PIN_HIT_METRES)
    : null;
  if (resident && residentLayer) {
    const address = asString(resident.properties?.ADRESSE);
    return {
      ...unknownPlace(point),
      name: address || "Resident-only bay",
      type: "resident_bay",
      capacity: asNumber(resident.properties?.STELLPL_ANZ),
      disabled_only: null,
      resident_only: true,
      resident_district: districtFromAddress(address),
      tariff_type: "resident_only",
      tariff_details: {
        exception: asString(resident.properties?.AUSNAHME_TXT),
      },
      payment_methods: [],
      source_url: residentLayer.source_url,
      last_verified: residentLayer.last_verified,
    };
  }

  const disabledLayer = usableLayer(catalog, "disabled_bays");
  const disabled = disabledLayer
    ? nearestFeature(point, layers.disabled, PIN_HIT_METRES)
    : null;
  if (disabled && disabledLayer) {
    const street = asString(disabled.properties?.STRNAM);
    return {
      ...unknownPlace(point),
      name: street ? `${street} disabled bay` : "Disabled bay",
      type: "disabled_bay",
      capacity: asNumber(disabled.properties?.STELLPL_ANZ),
      disabled_only: true,
      resident_only: null,
      resident_district: asNumber(disabled.properties?.BEZIRK),
      tariff_type: "unknown",
      tariff_details: {
        zeitraum: asString(disabled.properties?.ZEITRAUM),
        category: asString(disabled.properties?.KATEGORIE_TXT),
      },
      source_url: disabledLayer.source_url,
      last_verified: disabledLayer.last_verified,
    };
  }

  const garageLayer = usableLayer(catalog, "garages");
  const garage = garageLayer
    ? nearestFeature(point, layers.garages, PIN_HIT_METRES)
    : null;
  if (garage && garageLayer) {
    const parkAndRide = asString(garage.properties?.PARK_AND_RIDE) === "Y";
    const disabledFlag = asString(garage.properties?.BEHINDERTENPARKPL);
    return {
      ...unknownPlace(point),
      name: asString(garage.properties?.BEZEICHNUNG) || "Garage",
      type: parkAndRide ? "park_and_ride" : "garage",
      disabled_only:
        disabledFlag === "Y" ? true : disabledFlag === "N" ? false : null,
      resident_only: null,
      tariff_type: "unknown",
      tariff_details: {
        note: "Garage prices are not in the WFS layer.",
      },
      source_url: asString(garage.properties?.WEBLINK_WK_DE) || garageLayer.source_url,
      last_verified: garageLayer.last_verified,
    };
  }

  const kerbLayer = usableLayer(catalog, "kerbs");
  const kerb = kerbLayer
    ? nearestFeature(point, layers.kerbs, PIN_HIT_METRES)
    : null;
  if (kerb && kerbLayer) {
    const street = asString(kerb.properties?.STRNAM) ?? "";
    const range = asString(kerb.properties?.GELTUNGSBEREICH) ?? "";
    const zeitraum = asString(kerb.properties?.ZEITRAUM);
    const dauer = asString(kerb.properties?.DAUER);
    return {
      ...unknownPlace(point),
      name: `${street} ${range}`.trim() || "Short-term kerb",
      type: "shopping_street_kerb",
      disabled_only: false,
      resident_only: false,
      resident_district: asNumber(kerb.properties?.BEZIRK),
      tariff_type: classifyTariff(zeitraum, dauer),
      tariff_details: { zeitraum, dauer },
      payment_methods: ["paper_voucher", "handyparken"],
      source_url: kerbLayer.source_url,
      last_verified: kerbLayer.last_verified,
    };
  }

  const zoneLayer = usableLayer(catalog, "zones");
  const zone =
    zoneLayer && layers.zones
      ? layers.zones.features.find((feature) =>
          pointInGeometry(point.lng, point.lat, feature.geometry),
        )
      : null;
  if (zone && zoneLayer) {
    const zeitraum = asString(zone.properties?.ZEITRAUM);
    const dauer = asString(zone.properties?.DAUER);
    const district = asNumber(zone.properties?.BEZIRK);
    return {
      ...unknownPlace(point),
      name: district
        ? `Short-term zone, district ${district}`
        : "Short-term zone at pin",
      type: "city_zone",
      disabled_only: null,
      resident_only: false,
      resident_district: district,
      tariff_type: classifyTariff(zeitraum, dauer),
      tariff_details: { zeitraum, dauer },
      payment_methods: ["paper_voucher", "handyparken"],
      source_url: zoneLayer.source_url,
      last_verified: zoneLayer.last_verified,
    };
  }

  return unknownPlace(point);
}

export function inspectPin(input: {
  point: { lat: number; lng: number };
  layers: PinLayers;
  catalog: MapLayerCatalog;
  arrival: string | Date;
  stayMinutes: number;
  rules: RulesData;
  vehicle: VehicleProfile;
}): PinInspection {
  const place = placeAtPin(input.point, input.layers, input.catalog);
  return {
    place,
    fee: calculatePlaceFee(
      place,
      input.arrival,
      input.stayMinutes,
      input.rules,
      input.vehicle,
    ),
    match: matchVehicle(input.vehicle, place),
    windows: freeTimeWindows(place, input.rules, input.vehicle),
  };
}
