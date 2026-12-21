import type { Place } from "../types.ts";
import { classifyTariff, pointInGeometry } from "./geo.ts";

export type MapLayerCatalog = {
  source_url: string;
  last_verified: string;
  attribution: string;
  layers: Record<
    string,
    {
      id: string;
      source_url: string;
      last_verified: string;
      file: string;
      feature_count: number;
    }
  >;
};

export type ZoneFeatureCollection = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    properties: {
      BEZIRK: number | null;
      ZEITRAUM: string | null;
      DAUER: string | null;
      WEBLINK2: string | null;
    };
    geometry: { type: string; coordinates: unknown };
  }[];
};

export function layerIsUsable(layer: {
  source_url?: string | null;
  last_verified?: string | null;
}): boolean {
  return Boolean(layer.source_url && layer.last_verified);
}

export async function loadJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${url}`);
  }
  return (await response.json()) as T;
}

export function nearbyPlaces(
  places: Place[],
  origin: { lat: number; lng: number },
  maxMetres: number,
  distanceMetres: (
    from: { lat: number; lng: number },
    to: { lat: number; lng: number },
  ) => number,
): Place[] {
  return places.filter(
    (place) => distanceMetres(origin, place) <= maxMetres,
  );
}

export function zonePlaceAtOrigin(
  zones: ZoneFeatureCollection,
  origin: { lat: number; lng: number },
  catalog: MapLayerCatalog,
): Place | null {
  const layer = catalog.layers.zones;
  if (!layer || !layerIsUsable(layer)) return null;
  const match = zones.features.find((feature) =>
    pointInGeometry(origin.lng, origin.lat, feature.geometry),
  );
  if (!match) return null;
  const tariff = classifyTariff(
    match.properties.ZEITRAUM,
    match.properties.DAUER,
  );
  return {
    id: "wfs-zone-at-destination",
    name: match.properties.BEZIRK
      ? `Short-term zone, district ${match.properties.BEZIRK}`
      : "Short-term zone at destination",
    type: "city_zone",
    lat: origin.lat,
    lng: origin.lng,
    capacity: null,
    max_height_m: null,
    max_width_m: null,
    max_length_m: null,
    allowed_classes: null,
    ev_only: null,
    ev_connectors: null,
    disabled_only: null,
    resident_only: false,
    resident_district: match.properties.BEZIRK,
    tariff_type: tariff,
    tariff_details: {
      zeitraum: match.properties.ZEITRAUM,
      dauer: match.properties.DAUER,
    },
    payment_methods: ["paper_voucher", "handyparken"],
    source_url: layer.source_url,
    last_verified: layer.last_verified,
    demo: false,
  };
}
