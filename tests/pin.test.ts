import { describe, expect, it } from "vitest";
import rulesFile from "../data/rules.json";
import { inspectPin } from "../src/geodata/pin.ts";
import type { RulesData, VehicleProfile } from "../src/types.ts";

const rules = rulesFile as RulesData;
const car: VehicleProfile = {
  class: "car",
  length_m: 4,
  width_m: 1.7,
  height_m: 1.5,
  powertrain: "petrol_diesel",
  evConnectors: [],
  disabledPermit: false,
  residentDistrict: null,
};

const catalog = {
  source_url: "https://data.wien.gv.at/daten/geo",
  last_verified: "2026-12-22",
  attribution: "Datenquelle: Stadt Wien – data.wien.gv.at",
  layers: {
    zones: {
      id: "zones",
      source_url: "https://data.wien.gv.at/daten/geo",
      last_verified: "2026-12-22",
      file: "/data/wfs/kurzparkzonen.geojson",
      feature_count: 1,
    },
    kerbs: {
      id: "kerbs",
      source_url: "https://data.wien.gv.at/daten/geo",
      last_verified: "2026-12-22",
      file: "/data/wfs/kurzparkstreifen.geojson",
      feature_count: 1,
    },
    resident_bays: {
      id: "resident_bays",
      source_url: "https://data.wien.gv.at/daten/geo",
      last_verified: "2026-12-22",
      file: "/data/wfs/anrainer.geojson",
      feature_count: 1,
    },
  },
};

const cityZone = {
  type: "FeatureCollection" as const,
  features: [
    {
      type: "Feature" as const,
      properties: {
        BEZIRK: 1,
        ZEITRAUM: "Mo.-Fr. (werkt.) v. 9-22 Uhr",
        DAUER: "2 h",
        WEBLINK2: null,
      },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [16.37, 48.205],
            [16.38, 48.205],
            [16.38, 48.212],
            [16.37, 48.212],
            [16.37, 48.205],
          ],
        ],
      },
    },
  ],
};

const unknownZone = {
  ...cityZone,
  features: [
    {
      ...cityZone.features[0],
      properties: {
        BEZIRK: 1,
        ZEITRAUM: "Mo.-Fr. (werkt.) v. 8-11 Uhr",
        DAUER: "2 h",
        WEBLINK2: null,
      },
    },
  ],
};

const resident = {
  type: "FeatureCollection" as const,
  features: [
    {
      type: "Feature" as const,
      properties: {
        ADRESSE: "1, Testgasse 1",
        AUSNAHME_TXT: "Anwohnerparken 1. Bezirk",
        STELLPL_ANZ: 4,
        WEITERE_INF: null,
      },
      geometry: {
        type: "LineString",
        coordinates: [
          [16.3737, 48.2082],
          [16.3739, 48.2082],
        ],
      },
    },
  ],
};

const empty = { type: "FeatureCollection" as const, features: [] };

const layers = {
  zones: cityZone,
  kerbs: empty,
  resident,
  disabled: empty,
  garages: empty,
};

const inside = { lat: 48.2082, lng: 16.3738 };
const inZone = { lat: 48.207, lng: 16.372 };
const outside = { lat: 48.25, lng: 16.45 };

describe("map pin details", () => {
  it("marks a pin in a city zone paid on Tuesday 10:00 with a known fee", () => {
    const result = inspectPin({
      point: inZone,
      layers,
      catalog,
      arrival: "2026-12-22T10:00:00+01:00",
      stayMinutes: 60,
      rules,
      vehicle: car,
    });
    expect(result.fee.status).toBe("paid");
    expect(result.fee.fee_eur).toBe(3.4);
    expect(result.windows.status).toBe("known");
    expect(result.windows.windows).toEqual([
      { kind: "span", start: "22:00", end: "09:00" },
      { kind: "all_weekend" },
    ]);
  });

  it("marks a pin in a city zone free on Tuesday 22:30", () => {
    const result = inspectPin({
      point: inZone,
      layers,
      catalog,
      arrival: "2026-12-22T22:30:00+01:00",
      stayMinutes: 60,
      rules,
      vehicle: car,
    });
    expect(result.fee.status).toBe("free");
    expect(result.fee.fee_eur).toBe(0);
  });

  it("marks a pin on a resident bay forbidden", () => {
    const result = inspectPin({
      point: inside,
      layers,
      catalog,
      arrival: "2026-12-22T10:00:00+01:00",
      stayMinutes: 60,
      rules,
      vehicle: car,
    });
    expect(result.place.resident_only).toBe(true);
    expect(result.fee.status).toBe("forbidden");
  });

  it("says unknown when the pin has no known rule", () => {
    const result = inspectPin({
      point: outside,
      layers: { ...layers, resident: empty },
      catalog,
      arrival: "2026-12-22T10:00:00+01:00",
      stayMinutes: 60,
      rules,
      vehicle: car,
    });
    expect(result.fee.status).toBe("unknown");
    expect(result.fee.fee_eur).toBeNull();
    expect(result.windows.status).toBe("unknown");
    expect(result.match.status).toBe("unknown");
  });

  it("does not treat unrecognized zone hours as free", () => {
    const result = inspectPin({
      point: { lat: 48.207, lng: 16.372 },
      layers: { ...layers, zones: unknownZone, resident: empty },
      catalog,
      arrival: "2026-12-22T22:30:00+01:00",
      stayMinutes: 60,
      rules,
      vehicle: car,
    });
    expect(result.fee.status).toBe("unknown");
    expect(result.fee.status).not.toBe("free");
    expect(result.windows.status).toBe("unknown");
  });

  it("does not treat Christmas Friday as free", () => {
    const result = inspectPin({
      point: { lat: 48.207, lng: 16.372 },
      layers: { ...layers, resident: empty },
      catalog,
      arrival: "2026-12-25T10:00:00+01:00",
      stayMinutes: 60,
      rules,
      vehicle: car,
    });
    expect(result.fee.status).toBe("paid");
    expect(result.fee.fee_eur).toBe(3.4);
  });

  it("keeps vehicle fit unknown when the pin has no size limits", () => {
    const result = inspectPin({
      point: { lat: 48.207, lng: 16.372 },
      layers: { ...layers, resident: empty },
      catalog,
      arrival: "2026-12-22T10:00:00+01:00",
      stayMinutes: 60,
      rules,
      vehicle: car,
    });
    expect(result.match.status).toBe("unknown");
  });
});
