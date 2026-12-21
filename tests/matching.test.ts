import { describe, expect, it } from "vitest";
import { matchVehicle } from "../src/matching/index.ts";
import type { Place, VehicleProfile } from "../src/types.ts";

const baseVehicle: VehicleProfile = {
  class: "car",
  length_m: 4.2,
  width_m: 1.8,
  height_m: 2.05,
  powertrain: "petrol_diesel",
  evConnectors: [],
  disabledPermit: false,
  residentDistrict: null,
};

function garage(overrides: Partial<Place> = {}): Place {
  return {
    id: "test-garage",
    name: "DEMO Test Garage",
    type: "garage",
    lat: 48.2082,
    lng: 16.3738,
    capacity: 10,
    max_height_m: 1.9,
    max_width_m: 2.2,
    max_length_m: 5.0,
    allowed_classes: ["car", "van", "motorcycle"],
    ev_only: false,
    ev_connectors: [],
    disabled_only: false,
    resident_only: false,
    tariff_type: "demo_garage_hourly",
    tariff_details: { demo: true, eur_per_started_hour: 4 },
    payment_methods: ["card"],
    source_url: null,
    last_verified: null,
    demo: true,
    data_label: "DEMO DATA",
    ...overrides,
  };
}

describe("vehicle matching", () => {
  it("does not fit when height 2.05 exceeds limit 1.90 and names both numbers", () => {
    const result = matchVehicle(
      { ...baseVehicle, height_m: 2.05 },
      garage({ max_height_m: 1.9 }),
    );
    expect(result.status).toBe("does_not_fit");
    expect(result.reasons.join(" ")).toContain("2.05");
    expect(result.reasons.join(" ")).toContain("1.90");
  });

  it("fits when height 1.75 is under limit 1.90", () => {
    const result = matchVehicle(
      { ...baseVehicle, height_m: 1.75 },
      garage({ max_height_m: 1.9 }),
    );
    expect(result.status).toBe("fits");
  });

  it("is unknown when the height limit is null", () => {
    const result = matchVehicle(
      { ...baseVehicle, height_m: 1.75 },
      garage({ max_height_m: null }),
    );
    expect(result.status).toBe("unknown");
    expect(result.reasons.length).toBeGreaterThan(0);
  });

  it("does not fit a petrol car in an EV-only bay", () => {
    const result = matchVehicle(
      { ...baseVehicle, height_m: 1.5, powertrain: "petrol_diesel" },
      garage({
        ev_only: true,
        ev_connectors: ["type2"],
        max_height_m: 2.0,
      }),
    );
    expect(result.status).toBe("does_not_fit");
  });

  it("does not fit a non-resident in a resident-only bay", () => {
    const result = matchVehicle(
      { ...baseVehicle, height_m: 1.5, residentDistrict: null },
      garage({
        resident_only: true,
        resident_district: 1,
        max_height_m: 2.0,
      }),
    );
    expect(result.status).toBe("does_not_fit");
  });

  it("does not fit a disabled-only bay without a permit", () => {
    const result = matchVehicle(
      { ...baseVehicle, height_m: 1.5, disabledPermit: false },
      garage({
        disabled_only: true,
        max_height_m: 2.0,
      }),
    );
    expect(result.status).toBe("does_not_fit");
  });
});
