import type { FeatureCollection, Geometry, Point } from 'geojson';
import { registerZoneResolver } from '../fee';
import {
  ZoneIndex,
  type AnrainerProps,
  type GarageProperties,
  type KurzparkstreifenProps,
  type KurzparkzoneProps,
} from '../zones';

export interface LoadedGeodata {
  zoneIndex: ZoneIndex;
  zonesFc: FeatureCollection<Geometry, KurzparkzoneProps>;
  stripsFc: FeatureCollection<Geometry, KurzparkstreifenProps>;
  anrainerFc: FeatureCollection<Geometry, AnrainerProps>;
  garagenFc: FeatureCollection<Point, GarageProperties>;
}

let cachedPromise: Promise<LoadedGeodata> | null = null;

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load ${url}: HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export function loadGeodata(): Promise<LoadedGeodata> {
  if (!cachedPromise) {
    cachedPromise = Promise.all([
      fetchJson<FeatureCollection<Geometry, KurzparkzoneProps>>('/data/wfs/kurzparkzonen.geojson'),
      fetchJson<FeatureCollection<Geometry, KurzparkstreifenProps>>(
        '/data/wfs/kurzparkstreifen.geojson',
      ),
      fetchJson<FeatureCollection<Geometry, AnrainerProps>>('/data/wfs/anrainer.geojson'),
      fetchJson<FeatureCollection<Point, GarageProperties>>('/data/wfs/garagen.geojson'),
    ]).then(([zonesFc, stripsFc, anrainerFc, garagenFc]) => {
      const zoneIndex = new ZoneIndex(zonesFc, stripsFc, anrainerFc);
      registerZoneResolver((lat, lng) => zoneIndex.lookup(lat, lng));
      return { zoneIndex, zonesFc, stripsFc, anrainerFc, garagenFc };
    });
  }
  return cachedPromise;
}
