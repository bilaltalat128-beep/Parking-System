import { describe, expect, it } from "vitest";
import mapLayers from "../data/map_layers.json";
import placesFile from "../data/places.demo.json";
import rules from "../data/rules.json";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function collectRealRules(value: unknown, found: JsonObject[] = []): JsonObject[] {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectRealRules(item, found);
    }
    return found;
  }
  if (!isObject(value)) {
    return found;
  }
  const looksLikeRule =
    typeof value.id === "string" &&
    value.demo !== true &&
    ("source_url" in value ||
      "last_verified" in value ||
      "paid_windows" in value ||
      "eur_per_block" in value ||
      "methods" in value ||
      value.status === "[VERIFY]");
  if (looksLikeRule) {
    found.push(value);
  }
  for (const child of Object.values(value)) {
    collectRealRules(child, found);
  }
  return found;
}

describe("data files", () => {
  it("gives every real non-demo rule a source_url and last_verified", () => {
    const realRules = collectRealRules(rules);
    expect(realRules.length).toBeGreaterThan(0);
    for (const rule of realRules) {
      expect(rule.source_url, String(rule.id)).toEqual(expect.any(String));
      expect(String(rule.source_url).length).toBeGreaterThan(0);
      expect(rule.last_verified, String(rule.id)).toBe("2026-12-10");
    }
  });

  it("flags every demo place as DEMO DATA", () => {
    expect(placesFile.label).toBe("DEMO DATA");
    expect(placesFile.places).toHaveLength(8);
    for (const place of placesFile.places) {
      expect(place.demo).toBe(true);
      expect(place.data_label).toBe("DEMO DATA");
      expect(place.name.startsWith("DEMO")).toBe(true);
      expect(place.source_url).toBeNull();
      expect(place.last_verified).toBeNull();
    }
  });

  it("uses a real map layer only when source_url and last_verified are present", () => {
    expect(mapLayers.source_url).toBe("https://data.wien.gv.at/daten/geo");
    expect(mapLayers.last_verified).toBe("2026-12-22");
    for (const layer of Object.values(mapLayers.layers)) {
      expect(layer.source_url).toBe("https://data.wien.gv.at/daten/geo");
      expect(layer.last_verified).toBe("2026-12-22");
    }
  });

  it("keeps the public holiday list unverified and unused", () => {
    expect(rules.apply_public_holidays).toBe(false);
    expect(rules.public_holidays.status).toBe("[VERIFY]");
    expect(rules.public_holidays.dates).toBeNull();
    expect(rules.public_holidays.applied).toBe(false);
  });
});
