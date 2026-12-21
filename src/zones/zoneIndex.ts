import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point } from '@turf/helpers';
import type { Feature, FeatureCollection, Geometry, MultiPolygon, Polygon } from 'geojson';
import type { ZoneClassification } from '../fee';
import { computeBBox, pointInBBox, pointToLineGeometryMeters, type BBox } from './geoMath';

export interface KurzparkzoneProps {
  BEZIRK: number | null;
  ZEITRAUM: string | null;
  DAUER: string | null;
  WEBLINK2: string | null;
}

export interface KurzparkstreifenProps {
  BEZIRK: number | null;
  STRNAM: string | null;
  GELTUNGSBEREICH: string | null;
  ZEITRAUM: string | null;
  DAUER: string | null;
}

export interface AnrainerProps {
  ADRESSE: string | null;
  AUSNAHME_TXT: string | null;
  STELLPL_ANZ: number | null;
  WEITERE_INF: string | null;
}

interface IndexedFeature<P> {
  feature: Feature<Geometry, P>;
  bbox: BBox;
}

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function classifyTimedRules(
  zeitraumRaw: string | null,
  dauerRaw: string | null,
): { zoneType: 'normal' | 'shopping_street' | 'unknown'; customTimeText?: string } {
  const zeitraum = normalizeText(zeitraumRaw);
  const dauer = normalizeText(dauerRaw);

  if (
    /^Mo\.-Fr\.\s*\(werkt\.\)\s*v\.\s*9-22\s*(?:Uhr|h)$/i.test(zeitraum) &&
    /^2\s*h$/i.test(dauer)
  ) {
    return { zoneType: 'normal' };
  }

  if (
    /^Mo\.-Fr\.\s*\((?:werkt\.|w\.)\)\s*v\.\s*8-18\s*(?:Uhr|h)\s*[;,]\s*Sa\.\s*\((?:werkt\.|w\.)\)\s*v\.\s*8-12\s*(?:Uhr|h)$/i.test(
      zeitraum,
    ) &&
    /^1,5\s*h$/i.test(dauer)
  ) {
    return { zoneType: 'shopping_street' };
  }

  const label = [zeitraum, dauer ? `max ${dauer}` : ''].filter(Boolean).join(', ');
  return {
    zoneType: 'unknown',
    customTimeText: label || 'Non-standard short-term zone',
  };
}

export class ZoneIndex {
  private readonly zones: IndexedFeature<KurzparkzoneProps>[];
  private readonly strips: IndexedFeature<KurzparkstreifenProps>[];
  private readonly residentBays: IndexedFeature<AnrainerProps>[];

  constructor(
    zonesFc: FeatureCollection<Geometry, KurzparkzoneProps>,
    stripsFc: FeatureCollection<Geometry, KurzparkstreifenProps>,
    residentFc: FeatureCollection<Geometry, AnrainerProps>,
  ) {
    this.zones = zonesFc.features
      .filter((f) => f.geometry && (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'))
      .map((feature) => ({ feature, bbox: computeBBox(feature.geometry) }));

    this.strips = stripsFc.features
      .filter((f) => f.geometry)
      .map((feature) => ({ feature, bbox: computeBBox(feature.geometry) }));

    this.residentBays = residentFc.features
      .filter((f) => f.geometry)
      .map((feature) => ({ feature, bbox: computeBBox(feature.geometry) }));
  }

  lookup(lat: number, lng: number): ZoneClassification {
    const pt = point([lng, lat]);

    // 1. Check resident-only bays (Anrainerparkplätze, ~15m direct match, ~35m proximity warning)
    let closestResidentDist = Infinity;
    let closestResidentProps: AnrainerProps | null = null;
    for (const item of this.residentBays) {
      if (!pointInBBox(lng, lat, item.bbox, 0.0006)) continue;
      const dist = pointToLineGeometryMeters(lng, lat, item.feature.geometry);
      if (dist < closestResidentDist) {
        closestResidentDist = dist;
        closestResidentProps = item.feature.properties;
      }
    }

    if (closestResidentDist <= 15 && closestResidentProps) {
      return {
        zoneType: 'resident_only',
        zoneLabel: closestResidentProps.ADRESSE ?? 'Resident-only bay',
        customTimeText: closestResidentProps.AUSNAHME_TXT ?? undefined,
        source: 'wfs',
      };
    }

    const nearbyResidentBay =
      closestResidentDist <= 35 && closestResidentProps?.ADRESSE
        ? {
            address: closestResidentProps.ADRESSE,
            distanceM: Math.round(closestResidentDist),
          }
        : undefined;

    // 2. Check street-level shopping strips / special strips (~22m curb match)
    let closestStripDist = Infinity;
    let closestStripProps: KurzparkstreifenProps | null = null;
    for (const item of this.strips) {
      if (!pointInBBox(lng, lat, item.bbox, 0.0005)) continue;
      const dist = pointToLineGeometryMeters(lng, lat, item.feature.geometry);
      if (dist < closestStripDist) {
        closestStripDist = dist;
        closestStripProps = item.feature.properties;
      }
    }

    if (closestStripDist <= 22 && closestStripProps) {
      const classified = classifyTimedRules(closestStripProps.ZEITRAUM, closestStripProps.DAUER);
      const streetLabel = [closestStripProps.STRNAM, closestStripProps.GELTUNGSBEREICH]
        .filter(Boolean)
        .join(' ');
      return {
        zoneType: classified.zoneType,
        district: closestStripProps.BEZIRK ?? undefined,
        zoneLabel: streetLabel || undefined,
        customTimeText: classified.customTimeText,
        nearbyResidentBay,
        source: 'wfs',
      };
    }

    // 3. Check polygon short-term zones (KURZPARKZONEOGD)
    // Prefer shopping_street/special exception polygons if overlapping with a general district polygon.
    const matchedPolygons: KurzparkzoneProps[] = [];
    for (const item of this.zones) {
      if (!pointInBBox(lng, lat, item.bbox)) continue;
      const geom = item.feature.geometry as Polygon | MultiPolygon;
      if (booleanPointInPolygon(pt, geom)) {
        matchedPolygons.push(item.feature.properties);
      }
    }

    if (matchedPolygons.length > 0) {
      const parsed = matchedPolygons.map((props) => ({
        props,
        classified: classifyTimedRules(props.ZEITRAUM, props.DAUER),
      }));

      // Priority: explicit unknown/special exception > shopping_street > normal
      const chosen =
        parsed.find((p) => p.classified.zoneType === 'unknown') ??
        parsed.find((p) => p.classified.zoneType === 'shopping_street') ??
        parsed[0];

      return {
        zoneType: chosen.classified.zoneType,
        district: chosen.props.BEZIRK ?? undefined,
        zoneLabel: chosen.props.BEZIRK ? `District ${chosen.props.BEZIRK}` : undefined,
        customTimeText: chosen.classified.customTimeText,
        nearbyResidentBay,
        source: 'wfs',
      };
    }

    return {
      zoneType: 'unknown',
      nearbyResidentBay,
      source: 'outside',
    };
  }
}
