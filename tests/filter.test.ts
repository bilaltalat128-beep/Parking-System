import { describe, expect, it } from "vitest";
import { filterByFeeStatus } from "../src/filter/index.ts";
import type { RankedResult } from "../src/types.ts";

function result(
  id: string,
  status: RankedResult["fee"]["status"],
): RankedResult {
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
      status,
      fee_eur: status === "paid" ? 3.4 : status === "free" ? 0 : null,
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

const sample = [
  result("free-1", "free"),
  result("paid-1", "paid"),
  result("forbidden-1", "forbidden"),
  result("unknown-1", "unknown"),
];

describe("fee status filter", () => {
  it("keeps free results and paid results when searching for free parking", () => {
    const filtered = filterByFeeStatus(sample, "free");
    expect(filtered.map((item) => item.place.id)).toEqual(["free-1", "paid-1"]);
  });

  it("keeps only paid results", () => {
    const filtered = filterByFeeStatus(sample, "paid");
    expect(filtered.map((item) => item.place.id)).toEqual(["paid-1"]);
  });

  it("keeps only forbidden results", () => {
    const filtered = filterByFeeStatus(sample, "forbidden");
    expect(filtered.map((item) => item.place.id)).toEqual(["forbidden-1"]);
  });

  it("does not treat unknown as free", () => {
    const filtered = filterByFeeStatus(sample, "free");
    expect(filtered.some((item) => item.fee.status === "unknown")).toBe(false);
    expect(filtered.some((item) => item.place.id === "unknown-1")).toBe(false);
  });
});
