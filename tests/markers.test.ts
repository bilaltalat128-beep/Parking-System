import { describe, expect, it } from "vitest";
import { markersForMap } from "../src/map/markers.ts";
import type { RankedResult } from "../src/types.ts";

function result(id: string): RankedResult {
  return {
    place: {
      id,
      name: id,
      type: "city_zone_kerb",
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
      resident_only: null,
      tariff_type: "city_wide_short_term",
      tariff_details: {},
      payment_methods: null,
      source_url: null,
      last_verified: null,
      demo: true,
    },
    match: { status: "unknown", reasons: ["unknown"], fit_margin_m: null },
    fee: {
      status: "paid",
      fee_eur: 3.4,
      paid_from: null,
      paid_until: null,
      max_stay_min: null,
      warnings: [],
      rules_used: [],
      breakdown: [],
    },
    walk_m: 10,
    walk_min: 1,
    score: 1,
    why: [],
  };
}

const ranked = Array.from({ length: 20 }, (_, index) => result(`place-${index + 1}`));

describe("map markers", () => {
  it("shows only the top ranked places", () => {
    const shown = markersForMap(ranked, null);
    expect(shown).toHaveLength(12);
    expect(shown.map((item) => item.place.id)).toEqual(
      ranked.slice(0, 12).map((item) => item.place.id),
    );
  });

  it("keeps the selected result even when it is outside the top list", () => {
    const shown = markersForMap(ranked, "place-18");
    expect(shown.map((item) => item.place.id)).toContain("place-18");
    expect(shown).toHaveLength(13);
  });

  it("does not duplicate the selected result when it is already shown", () => {
    const shown = markersForMap(ranked, "place-2");
    expect(shown.filter((item) => item.place.id === "place-2")).toHaveLength(1);
    expect(shown).toHaveLength(12);
  });
});
