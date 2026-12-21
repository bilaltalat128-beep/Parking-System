import type { Geometry, Position } from 'geojson';

export type BBox = [minLng: number, minLat: number, maxLng: number, maxLat: number];

function walkPositions(coords: unknown, visit: (pos: Position) => void): void {
  if (!Array.isArray(coords)) return;
  if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    visit(coords as Position);
    return;
  }
  for (const child of coords) {
    walkPositions(child, visit);
  }
}

export function computeBBox(geometry: Geometry): BBox {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  if ('coordinates' in geometry) {
    walkPositions(geometry.coordinates, ([lng, lat]) => {
      if (lng < minLng) minLng = lng;
      if (lat < minLat) minLat = lat;
      if (lng > maxLng) maxLng = lng;
      if (lat > maxLat) maxLat = lat;
    });
  }

  return [minLng, minLat, maxLng, maxLat];
}

export function pointInBBox(lng: number, lat: number, bbox: BBox, marginDeg = 0): boolean {
  return (
    lng >= bbox[0] - marginDeg &&
    lng <= bbox[2] + marginDeg &&
    lat >= bbox[1] - marginDeg &&
    lat <= bbox[3] + marginDeg
  );
}

/**
 * Local equirectangular point-to-segment distance in meters (accurate within Vienna).
 */
export function pointToSegmentMeters(
  lng: number,
  lat: number,
  a: Position,
  b: Position,
): number {
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const metersPerDegLng = 111_320 * cosLat;
  const metersPerDegLat = 110_574;

  const ax = (a[0] - lng) * metersPerDegLng;
  const ay = (a[1] - lat) * metersPerDegLat;
  const bx = (b[0] - lng) * metersPerDegLng;
  const by = (b[1] - lat) * metersPerDegLat;

  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;

  if (lenSq === 0) {
    return Math.hypot(ax, ay);
  }

  const t = Math.max(0, Math.min(1, -(ax * abx + ay * aby) / lenSq));
  const closestX = ax + t * abx;
  const closestY = ay + t * aby;
  return Math.hypot(closestX, closestY);
}

export function pointToLineGeometryMeters(
  lng: number,
  lat: number,
  geometry: Geometry,
): number {
  let minDist = Infinity;

  const checkLine = (line: Position[]) => {
    for (let i = 0; i < line.length - 1; i++) {
      const d = pointToSegmentMeters(lng, lat, line[i], line[i + 1]);
      if (d < minDist) minDist = d;
    }
  };

  if (geometry.type === 'LineString') {
    checkLine(geometry.coordinates);
  } else if (geometry.type === 'MultiLineString') {
    for (const line of geometry.coordinates) {
      checkLine(line);
    }
  }

  return minDist;
}
