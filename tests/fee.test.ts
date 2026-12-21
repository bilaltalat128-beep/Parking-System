import { describe, expect, it } from "vitest";
import rules from "../data/rules.json";
import { calculateFee } from "../src/fee/index.ts";
import type { RulesData } from "../src/types.ts";

const rulesData = rules as RulesData;

const car = {
  class: "car" as const,
  powertrain: "petrol_diesel" as const,
  disabledPermit: false,
};

describe("street fee", () => {
  it("charges 3.40 for Tuesday 10:00 and 60 minutes", () => {
    const result = calculateFee({
      arrival: "2026-12-22T10:00:00+01:00",
      stayMinutes: 60,
      zoneId: "city_wide_short_term",
      rules: rulesData,
      vehicle: car,
    });
    expect(result.fee_eur).toBe(3.4);
    expect(result.status).toBe("paid");
    expect(result.rules_used.some((rule) => rule.source_url.length > 0)).toBe(
      true,
    );
  });

  it("charges 6.80 for Tuesday 10:00 and 120 minutes", () => {
    const result = calculateFee({
      arrival: "2026-12-22T10:00:00+01:00",
      stayMinutes: 120,
      zoneId: "city_wide_short_term",
      rules: rulesData,
      vehicle: car,
    });
    expect(result.fee_eur).toBe(6.8);
    expect(result.status).toBe("paid");
  });

  it("charges 0 for Tuesday 10:00 and 15 minutes", () => {
    const result = calculateFee({
      arrival: "2026-12-22T10:00:00+01:00",
      stayMinutes: 15,
      zoneId: "city_wide_short_term",
      rules: rulesData,
      vehicle: car,
    });
    expect(result.fee_eur).toBe(0);
  });

  it("warns when Tuesday 10:00 stay is 150 minutes", () => {
    const result = calculateFee({
      arrival: "2026-12-22T10:00:00+01:00",
      stayMinutes: 150,
      zoneId: "city_wide_short_term",
      rules: rulesData,
      vehicle: car,
    });
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.max_stay_min).toBe(120);
  });

  it("charges 0 for Tuesday 22:30 and 60 minutes", () => {
    const result = calculateFee({
      arrival: "2026-12-22T22:30:00+01:00",
      stayMinutes: 60,
      zoneId: "city_wide_short_term",
      rules: rulesData,
      vehicle: car,
    });
    expect(result.fee_eur).toBe(0);
    expect(result.status).toBe("free");
  });

  it("charges 0 for Saturday 11:00 in the normal zone", () => {
    const result = calculateFee({
      arrival: "2026-12-26T11:00:00+01:00",
      stayMinutes: 60,
      zoneId: "city_wide_short_term",
      rules: rulesData,
      vehicle: car,
    });
    expect(result.fee_eur).toBe(0);
    expect(result.status).toBe("free");
  });

  it("charges 5.10 for Saturday 10:00 shopping street and 90 minutes", () => {
    const result = calculateFee({
      arrival: "2026-12-26T10:00:00+01:00",
      stayMinutes: 90,
      zoneId: "shopping_street",
      rules: rulesData,
      vehicle: car,
    });
    expect(result.fee_eur).toBe(5.1);
    expect(result.status).toBe("paid");
  });

  it("warns when Saturday 10:00 shopping street stay is 120 minutes", () => {
    const result = calculateFee({
      arrival: "2026-12-26T10:00:00+01:00",
      stayMinutes: 120,
      zoneId: "shopping_street",
      rules: rulesData,
      vehicle: car,
    });
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.max_stay_min).toBe(90);
  });
});
