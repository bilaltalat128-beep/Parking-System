import { describe, expect, it } from "vitest";
import placesFile from "../data/places.demo.json";
import rulesFile from "../data/rules.json";
import { nextFreeTime } from "../src/fee/index.ts";
import { filterByFeeStatus } from "../src/filter/index.ts";
import type { Place, RankedResult, RulesData } from "../src/types.ts";

const rules = rulesFile as RulesData;
const places = placesFile.places as Place[];
const car = {
  class: "car" as const,
  powertrain: "petrol_diesel" as const,
  disabledPermit: false,
};

function placeById(id: string): Place {
  const place = places.find((item) => item.id === id);
  if (!place) throw new Error(`Missing place ${id}`);
  return place;
}

function ranked(
  id: string,
  status: RankedResult["fee"]["status"],
): RankedResult {
  return {
    place: {
      ...placeById("demo-kerb-epsilon"),
      id,
      name: id,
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

describe("next free time", () => {
  it("says free from 22:00 for a city zone on Tuesday 10:00", () => {
    const result = nextFreeTime(
      placeById("demo-kerb-epsilon"),
      "2026-12-22T10:00:00+01:00",
      rules,
      car,
    );
    expect(result.status).toBe("at");
    expect(result.time).toBe("22:00");
  });

  it("says free from 12:00 for a shopping street on Saturday 10:00", () => {
    const shopping: Place = {
      ...placeById("demo-kerb-epsilon"),
      id: "shopping",
      tariff_type: "shopping_street",
    };
    const result = nextFreeTime(
      shopping,
      "2026-12-26T10:00:00+01:00",
      rules,
      car,
    );
    expect(result.status).toBe("at");
    expect(result.time).toBe("12:00");
  });

  it("says free now after city-zone paid hours", () => {
    const result = nextFreeTime(
      placeById("demo-kerb-epsilon"),
      "2026-12-22T22:30:00+01:00",
      rules,
      car,
    );
    expect(result.status).toBe("now");
  });

  it("does not guess a free time for a demo garage", () => {
    const result = nextFreeTime(
      placeById("demo-garage-beta"),
      "2026-12-22T10:00:00+01:00",
      rules,
      car,
    );
    expect(result.status).toBe("unknown");
    expect(result.time).toBeNull();
  });

  it("does not treat Christmas Friday as free", () => {
    const fee = nextFreeTime(
      placeById("demo-kerb-epsilon"),
      "2026-12-25T10:00:00+01:00",
      rules,
      car,
    );
    expect(fee.status).toBe("at");
    expect(fee.time).toBe("22:00");
  });

  it("keeps motorcycle street free time unknown", () => {
    const result = nextFreeTime(
      placeById("demo-kerb-epsilon"),
      "2026-12-22T10:00:00+01:00",
      rules,
      { class: "motorcycle", powertrain: "petrol_diesel", disabledPermit: false },
    );
    expect(result.status).toBe("unknown");
  });
});

describe("Free filter with upcoming free times", () => {
  const sample = [
    ranked("free-1", "free"),
    ranked("paid-1", "paid"),
    ranked("forbidden-1", "forbidden"),
    ranked("unknown-1", "unknown"),
  ];

  it("keeps free places and paid places that can show a free-from time", () => {
    const filtered = filterByFeeStatus(sample, "free");
    expect(filtered.map((item) => item.place.id)).toEqual(["free-1", "paid-1"]);
  });

  it("does not show unknown parking as free", () => {
    const filtered = filterByFeeStatus(sample, "free");
    expect(filtered.some((item) => item.fee.status === "unknown")).toBe(false);
    expect(filtered.some((item) => item.place.id === "unknown-1")).toBe(false);
  });
});
