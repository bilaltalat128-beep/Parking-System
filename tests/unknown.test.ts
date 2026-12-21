import { describe, expect, it } from "vitest";
import rules from "../data/rules.json";
import { calculatePlaceFee } from "../src/fee/index.ts";
import { filterByFeeStatus } from "../src/filter/index.ts";
import type { Place, RankedResult, RulesData } from "../src/types.ts";

const rulesData = rules as RulesData;
const car = {
  class: "car" as const,
  powertrain: "petrol_diesel" as const,
  disabledPermit: false,
  residentDistrict: null,
};

function place(overrides: Partial<Place>): Place {
  return {
    id: "real-1",
    name: "Real place",
    type: "garage",
    lat: 48.2082,
    lng: 16.3738,
    capacity: null,
    max_height_m: null,
    max_width_m: null,
    max_length_m: null,
    allowed_classes: null,
    ev_only: null,
    ev_connectors: null,
    disabled_only: null,
    resident_only: false,
    tariff_type: "unknown",
    tariff_details: {},
    payment_methods: null,
    source_url: "https://data.wien.gv.at/daten/geo",
    last_verified: "2026-12-10",
    demo: false,
    ...overrides,
  };
}

describe("unknown fee status", () => {
  it("returns unknown when the tariff is missing", () => {
    const fee = calculatePlaceFee(
      place({ tariff_type: "unknown" }),
      "2026-12-22T10:00:00+01:00",
      60,
      rulesData,
      car,
    );
    expect(fee.status).toBe("unknown");
    expect(fee.fee_eur).toBeNull();
  });

  it("does not call a missing tariff free", () => {
    const fee = calculatePlaceFee(
      place({ tariff_type: "unknown" }),
      "2026-12-26T11:00:00+01:00",
      60,
      rulesData,
      car,
    );
    expect(fee.status).not.toBe("free");
    expect(fee.status).toBe("unknown");
  });

  it("does not treat a public holiday weekday as free", () => {
    const fee = calculatePlaceFee(
      place({
        type: "city_zone_kerb",
        tariff_type: "city_wide_short_term",
        resident_only: false,
      }),
      "2026-12-25T10:00:00+01:00",
      60,
      rulesData,
      car,
    );
    expect(fee.status).toBe("paid");
    expect(fee.fee_eur).toBe(3.4);
  });

  it("changes free and paid with arrival time", () => {
    const kerb = place({
      type: "city_zone_kerb",
      tariff_type: "city_wide_short_term",
    });
    const weekday = calculatePlaceFee(
      kerb,
      "2026-12-22T10:00:00+01:00",
      60,
      rulesData,
      car,
    );
    const saturday = calculatePlaceFee(
      kerb,
      "2026-12-26T11:00:00+01:00",
      60,
      rulesData,
      car,
    );
    expect(weekday.status).toBe("paid");
    expect(saturday.status).toBe("free");
  });

  it("keeps unknown results out of the free filter", () => {
    const unknownResult = {
      place: place({}),
      match: { status: "unknown" as const, reasons: [], fit_margin_m: null },
      fee: {
        status: "unknown" as const,
        fee_eur: null,
        paid_from: null,
        paid_until: null,
        max_stay_min: null,
        warnings: [],
        rules_used: [],
        breakdown: [],
      },
      walk_m: 1,
      walk_min: 1,
      score: 1,
      why: [],
    } satisfies RankedResult;
    expect(filterByFeeStatus([unknownResult], "free")).toEqual([]);
  });
});
