import type { FeatureCollection, Geometry, Point } from 'geojson';
import { describe, expect, it } from 'vitest';
import { calculate, parseViennaWallTime } from '../src/fee';
import {
  findNearestGarages,
  ZoneIndex,
  type AnrainerProps,
  type GarageProperties,
  type KurzparkstreifenProps,
  type KurzparkzoneProps,
} from '../src/zones';
import anrainerRaw from '../public/data/wfs/anrainer.geojson?raw';
import garagenRaw from '../public/data/wfs/garagen.geojson?raw';
import stripsRaw from '../public/data/wfs/kurzparkstreifen.geojson?raw';
import zonesRaw from '../public/data/wfs/kurzparkzonen.geojson?raw';

const zonesFc = JSON.parse(zonesRaw) as FeatureCollection<Geometry, KurzparkzoneProps>;
const stripsFc = JSON.parse(stripsRaw) as FeatureCollection<Geometry, KurzparkstreifenProps>;
const anrainerFc = JSON.parse(anrainerRaw) as FeatureCollection<Geometry, AnrainerProps>;
const garagenFc = JSON.parse(garagenRaw) as FeatureCollection<Point, GarageProperties>;

const zoneIndex = new ZoneIndex(zonesFc, stripsFc, anrainerFc);

describe('Vienna WFS geospatial zone lookup & garages', () => {
  it('maps 1st district / central Vienna (Weihburggasse) to normal zone', () => {
    const zone = zoneIndex.lookup(48.20498, 16.37621);
    expect(zone.zoneType).toBe('normal');
    expect(zone.district).toBe(1);

    const res = calculate(zone, parseViennaWallTime('2026-12-15T10:00'), 60);
    expect(res.status).toBe('paid');
    expect(res.feeEur).toBe(3.4);
  });

  it('maps Mariahilfer Straße 133 shopping strip to shopping_street (Saturday 10:00 paid)', () => {
    const zone = zoneIndex.lookup(48.19526, 16.33808);
    expect(zone.zoneType).toBe('shopping_street');
    expect(zone.zoneLabel).toContain('Mariahilfer Straße');

    const satRes = calculate(zone, parseViennaWallTime('2026-12-19T10:00'), 90);
    expect(satRes.status).toBe('paid');
    expect(satRes.feeEur).toBe(5.1);
    expect(satRes.maxStayMin).toBe(90);
  });

  it('maps Mariannengasse 2-6 resident bay (Anrainerparkplatz) to resident_only -> forbidden', () => {
    const zone = zoneIndex.lookup(48.21587, 16.35096);
    expect(zone.zoneType).toBe('resident_only');

    const res = calculate(zone, parseViennaWallTime('2026-12-20T14:00'), 60);
    expect(res.status).toBe('forbidden');
    expect(res.feeEur).toBeNull();
  });

  it('maps Vienna Airport Schwechat (outside Vienna short-term zone) to unknown', () => {
    const zone = zoneIndex.lookup(48.12605, 16.56536);
    expect(zone.zoneType).toBe('unknown');

    const res = calculate(zone, parseViennaWallTime('2026-12-15T10:00'), 60);
    expect(res.status).toBe('unknown');
    expect(res.feeEur).toBeNull();
  });

  it('maps District 22 special 8-11 Uhr exception zone to unknown with local signage note', () => {
    const zone = zoneIndex.lookup(48.1922, 16.46888);
    expect(zone.zoneType).toBe('unknown');
    expect(zone.district).toBe(22);
    expect(zone.customTimeText).toContain('8-11');

    const res = calculate(zone, parseViennaWallTime('2026-12-15T10:00'), 60);
    expect(res.status).toBe('unknown');
    expect(res.feeEur).toBeNull();
    expect(res.explanation.en).toContain('8-11');
  });

  it('finds nearest garages and Park & Ride facilities from GARAGENOGD', () => {
    const nearest = findNearestGarages(48.20498, 16.37621, garagenFc, { limit: 3 });
    expect(nearest).toHaveLength(3);
    expect(nearest[0].distanceKm).toBeLessThanOrEqual(nearest[1].distanceKm);

    const nearestPr = findNearestGarages(48.20498, 16.37621, garagenFc, {
      limit: 3,
      onlyParkAndRide: true,
    });
    expect(nearestPr).toHaveLength(3);
    expect(nearestPr.every((g) => g.isParkAndRide)).toBe(true);
  });
});
