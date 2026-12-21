import distance from '@turf/distance';
import { point } from '@turf/helpers';
import type { FeatureCollection, Point } from 'geojson';

export interface GarageProperties {
  GARAGE_ID: string | null;
  BETREIBER: string | null;
  BEZEICHNUNG: string | null;
  PLZ: number | null;
  ORT: string | null;
  ADRESSE: string | null;
  WEBLINK_BETR_DE: string | null;
  WEBLINK_BETR_EN: string | null;
  WEBLINK_WK_DE: string | null;
  WEBLINK_WK_EN: string | null;
  PARK_AND_RIDE: string | null;
  BEHINDERTENPARKPL: string | null;
}

export interface GarageCandidate {
  id: string;
  name: string;
  operator: string | null;
  address: string;
  postalCode: number | null;
  city: string | null;
  isParkAndRide: boolean;
  hasAccessibleParking: boolean;
  distanceKm: number;
  lat: number;
  lng: number;
  operatorUrl: string | null;
  parkenAtUrl: string | null;
}

export function findNearestGarages(
  lat: number,
  lng: number,
  garagesFc: FeatureCollection<Point, GarageProperties>,
  options: { limit?: number; onlyParkAndRide?: boolean } = {},
): GarageCandidate[] {
  const { limit = 5, onlyParkAndRide = false } = options;
  const origin = point([lng, lat]);

  const list: GarageCandidate[] = [];
  for (const feat of garagesFc.features) {
    if (!feat.geometry || feat.geometry.type !== 'Point') continue;
    const props = feat.properties;
    const isParkAndRide = props.PARK_AND_RIDE === 'Y';
    if (onlyParkAndRide && !isParkAndRide) continue;

    const [gLng, gLat] = feat.geometry.coordinates;
    const distKm = distance(origin, point([gLng, gLat]), { units: 'kilometers' });

    list.push({
      id: props.GARAGE_ID ?? `${gLat},${gLng}`,
      name: props.BEZEICHNUNG ?? 'Parking Garage',
      operator: props.BETREIBER ?? null,
      address: props.ADRESSE ?? '',
      postalCode: props.PLZ ?? null,
      city: props.ORT ?? null,
      isParkAndRide,
      hasAccessibleParking: props.BEHINDERTENPARKPL === 'Y',
      distanceKm: Number(distKm.toFixed(2)),
      lat: gLat,
      lng: gLng,
      operatorUrl: props.WEBLINK_BETR_EN || props.WEBLINK_BETR_DE || null,
      parkenAtUrl: props.WEBLINK_WK_EN || props.WEBLINK_WK_DE || null,
    });
  }

  list.sort((a, b) => a.distanceKm - b.distanceKm);
  return list.slice(0, limit);
}
