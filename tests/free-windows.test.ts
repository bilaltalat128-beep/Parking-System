import { describe, expect, it } from "vitest";
import placesFile from "../data/places.demo.json";
import rulesFile from "../data/rules.json";
import { formatFreeWindow, freeTimeWindows } from "../src/fee/freeWindows.ts";
import type { Place, RulesData } from "../src/types.ts";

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

describe("free time windows", () => {
  it("shows city-zone free windows as 22:00-09:00 and all weekend", () => {
    const result = freeTimeWindows(placeById("demo-kerb-epsilon"), rules, car);
    expect(result.status).toBe("known");
    expect(result.windows).toEqual([
      { kind: "span", start: "22:00", end: "09:00" },
      { kind: "all_weekend" },
    ]);
    expect(result.windows.map((window) => formatFreeWindow(window, "en"))).toEqual([
      "Free 22:00–09:00",
      "Free all weekend",
    ]);
  });

  it("shows shopping-street free windows from the verified paid hours", () => {
    const shopping: Place = {
      ...placeById("demo-kerb-epsilon"),
      id: "shopping",
      tariff_type: "shopping_street",
    };
    const result = freeTimeWindows(shopping, rules, car);
    expect(result.status).toBe("known");
    expect(result.windows).toEqual([
      { kind: "span", start: "18:00", end: "08:00" },
      { kind: "day_span", day: 6, start: "00:00", end: "08:00" },
      { kind: "day_from", day: 6, time: "12:00" },
      { kind: "all_day", day: 0 },
    ]);
    expect(result.windows.some((window) => window.kind === "all_weekend")).toBe(
      false,
    );
  });

  it("says unknown when the tariff is unknown", () => {
    const unknown: Place = {
      ...placeById("demo-kerb-epsilon"),
      id: "unknown-kerb",
      tariff_type: "unknown",
    };
    const result = freeTimeWindows(unknown, rules, car);
    expect(result.status).toBe("unknown");
    expect(result.windows).toEqual([]);
  });

  it("says unknown for a demo garage", () => {
    const result = freeTimeWindows(placeById("demo-garage-beta"), rules, car);
    expect(result.status).toBe("unknown");
    expect(result.windows).toEqual([]);
  });

  it("says unknown for motorcycle street windows", () => {
    const result = freeTimeWindows(placeById("demo-kerb-epsilon"), rules, {
      class: "motorcycle",
      powertrain: "petrol_diesel",
      disabledPermit: false,
    });
    expect(result.status).toBe("unknown");
  });

  it("does not treat holidays as an extra free window", () => {
    const result = freeTimeWindows(placeById("demo-kerb-epsilon"), rules, car);
    expect(rules.apply_public_holidays).toBe(false);
    expect(result.windows).toEqual([
      { kind: "span", start: "22:00", end: "09:00" },
      { kind: "all_weekend" },
    ]);
    expect(result.windows.some((window) => window.kind === "all_day")).toBe(
      false,
    );
  });
});
