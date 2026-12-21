export type Position = [number, number];

export function pointInRing(lng: number, lat: number, ring: Position[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function pointInPolygon(
  lng: number,
  lat: number,
  coordinates: Position[][],
): boolean {
  if (!coordinates[0] || !pointInRing(lng, lat, coordinates[0])) {
    return false;
  }
  for (let hole = 1; hole < coordinates.length; hole += 1) {
    if (pointInRing(lng, lat, coordinates[hole])) return false;
  }
  return true;
}

export function pointInGeometry(
  lng: number,
  lat: number,
  geometry: { type: string; coordinates: unknown },
): boolean {
  if (geometry.type === "Polygon") {
    return pointInPolygon(lng, lat, geometry.coordinates as Position[][]);
  }
  if (geometry.type === "MultiPolygon") {
    return (geometry.coordinates as Position[][][]).some((polygon) =>
      pointInPolygon(lng, lat, polygon),
    );
  }
  return false;
}

export function classifyTariff(
  zeitraum: string | null | undefined,
  dauer: string | null | undefined,
): "city_wide_short_term" | "shopping_street" | "unknown" {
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
