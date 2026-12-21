import { describe, expect, it } from "vitest";
import placesFile from "../data/places.demo.json";
import rankingFile from "../data/ranking_config.json";
import rulesFile from "../data/rules.json";
import presetsFile from "../data/vehicle_presets.json";
import { rankPlaces } from "../src/matching/index.ts";
import {
  parseVehicleGarage,
  serializeVehicleGarage,
  vehicleLabel,
} from "../src/vehicles/garage.ts";
import type {
  Place,
  RankingConfig,
  RulesData,
  SavedVehicle,
  VehicleProfile,
} from "../src/types.ts";

const places = placesFile.places as Place[];
const rules = rulesFile as RulesData;
const ranking = rankingFile as RankingConfig;
const origin = { lat: 48.2082, lng: 16.3738 };
const arrival = "2026-12-22T10:00:00+01:00";

function preset(id: string): VehicleProfile {
  const row = presetsFile.presets.find((item) => item.id === id);
  if (!row) throw new Error(`Missing preset ${id}`);
  return {
    class: row.class as VehicleProfile["class"],
    length_m: row.length_m,
    width_m: row.width_m,
    height_m: row.height_m,
    powertrain: "petrol_diesel",
    evConnectors: [],
    disabledPermit: false,
    residentDistrict: null,
  };
}

describe("saved vehicle ranking", () => {
  it("gives a motorcycle and a tall van different preferred results", () => {
    const motorcycle = rankPlaces(
      places,
      preset("motorcycle"),
      origin,
      arrival,
      60,
      rules,
      ranking,
    );
    const van = rankPlaces(
      places,
      preset("van"),
      origin,
      arrival,
      60,
      rules,
      ranking,
    );
    const motorcyclePreferred = motorcycle.find((item) => item.match.status === "fits");
    const vanPreferred = van.find((item) => item.match.status === "fits");
    expect(motorcyclePreferred?.place.id).toBeTruthy();
    expect(vanPreferred?.place.id).toBeTruthy();
    expect(motorcyclePreferred?.place.id).not.toBe(vanPreferred?.place.id);
    expect(motorcycle[0]?.match.status).toBe("fits");
    expect(van[0]?.match.status).toBe("fits");
  });

  it("keeps places that do not fit visible and marked", () => {
    const ranked = rankPlaces(
      places,
      preset("van"),
      origin,
      arrival,
      60,
      rules,
      ranking,
    );
    const blocked = ranked.filter((item) => item.match.status === "does_not_fit");
    expect(blocked.length).toBeGreaterThan(0);
    expect(ranked).toHaveLength(places.length);
  });

  it("keeps unknown fit unknown", () => {
    const ranked = rankPlaces(
      places,
      preset("motorcycle"),
      origin,
      arrival,
      60,
      rules,
      ranking,
    );
    const unknown = ranked.find((item) => item.place.id === "demo-garage-gamma");
    expect(unknown?.match.status).toBe("unknown");
    expect(unknown?.match.status).not.toBe("fits");
  });
});

describe("browser vehicle garage", () => {
  const motorcycle: SavedVehicle = {
    id: "veh-moto",
    ...preset("motorcycle"),
  };
  const van: SavedVehicle = {
    id: "veh-van",
    ...preset("van"),
    height_m: 2.1,
  };

  it("stores more than one vehicle without plate, name, email, or password", () => {
    const raw = serializeVehicleGarage([motorcycle, van]);
    expect(raw).not.toMatch(/plate|kennzeichen|email|password|secret/i);
    const parsed = parseVehicleGarage(raw);
    expect(parsed.map((item) => item.id)).toEqual(["veh-moto", "veh-van"]);
    expect(parsed[0]?.class).toBe("motorcycle");
    expect(parsed[1]?.class).toBe("van");
  });

  it("drops forbidden identity fields if they appear in stored data", () => {
    const parsed = parseVehicleGarage(
      JSON.stringify([
        {
          ...motorcycle,
          plate: "W-12345",
          name: "Ada",
          email: "ada@example.com",
          password: "secret",
        },
      ]),
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).not.toHaveProperty("plate");
    expect(parsed[0]).not.toHaveProperty("name");
    expect(parsed[0]).not.toHaveProperty("email");
    expect(parsed[0]).not.toHaveProperty("password");
  });

  it("labels a saved vehicle by class and size", () => {
    expect(vehicleLabel(motorcycle)).toContain("motorcycle");
    expect(vehicleLabel(motorcycle)).toContain("1.30");
  });
});
