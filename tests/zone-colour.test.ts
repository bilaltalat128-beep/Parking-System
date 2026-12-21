import { describe, expect, it } from "vitest";
import rulesFile from "../data/rules.json";
import {
  residentMapStatus,
  zoneFillColour,
  zoneMapStatus,
} from "../src/map/zoneColour.ts";
import type { RulesData } from "../src/types.ts";

const rules = rulesFile as RulesData;
const car = {
  class: "car" as const,
  powertrain: "petrol_diesel" as const,
  disabledPermit: false,
};

const city = {
  ZEITRAUM: "Mo.-Fr. (werkt.) v. 9-22 Uhr",
  DAUER: "2 h",
};
const shopping = {
  ZEITRAUM: "Mo.-Fr. (werkt.) v. 8-18 Uhr; Sa. (werkt.) v. 8-12 Uhr",
  DAUER: "1,5 h",
};
const unknownHours = {
  ZEITRAUM: "Mo-Sa something unverified",
  DAUER: "3 h",
};
const unverifiedZoneHours = {
  ZEITRAUM: "Mo.-Fr. (werkt.) v. 8-11 Uhr",
  DAUER: "2 h",
};

describe("zone map colour status", () => {
  it("marks a city zone paid on Tuesday 10:00", () => {
    expect(
      zoneMapStatus(city, "2026-12-22T10:00:00+01:00", rules, car),
    ).toBe("paid");
  });

  it("marks a city zone free on Tuesday 22:30", () => {
    expect(
      zoneMapStatus(city, "2026-12-22T22:30:00+01:00", rules, car),
    ).toBe("free");
  });

  it("marks a city zone free on Saturday 11:00", () => {
    expect(
      zoneMapStatus(city, "2026-12-26T11:00:00+01:00", rules, car),
    ).toBe("free");
  });

  it("marks a shopping street paid on Saturday 10:00 and free at 13:00", () => {
    expect(
      zoneMapStatus(shopping, "2026-12-26T10:00:00+01:00", rules, car),
    ).toBe("paid");
    expect(
      zoneMapStatus(shopping, "2026-12-26T13:00:00+01:00", rules, car),
    ).toBe("free");
  });

  it("keeps unrecognized zone hours unknown and never free", () => {
    expect(
      zoneMapStatus(unknownHours, "2026-12-22T22:30:00+01:00", rules, car),
    ).toBe("unknown");
  });

  it("does not treat Christmas Friday as free", () => {
    expect(
      zoneMapStatus(city, "2026-12-25T10:00:00+01:00", rules, car),
    ).toBe("paid");
  });

  it("keeps motorcycle zone status unknown and never free", () => {
    expect(
      zoneMapStatus(city, "2026-12-22T22:30:00+01:00", rules, {
        class: "motorcycle",
        powertrain: "petrol_diesel",
        disabledPermit: false,
      }),
    ).toBe("unknown");
  });

  it("keeps the 8-11 hour zone unknown and never free", () => {
    expect(
      zoneMapStatus(unverifiedZoneHours, "2026-12-22T22:30:00+01:00", rules, car),
    ).toBe("unknown");
    expect(
      zoneMapStatus(unverifiedZoneHours, "2026-12-22T10:00:00+01:00", rules, car),
    ).toBe("unknown");
  });

  it("marks resident bays forbidden and never free", () => {
    expect(residentMapStatus()).toBe("forbidden");
  });

  it("uses green only for free zones", () => {
    const free = zoneFillColour("free");
    const paid = zoneFillColour("paid");
    const forbidden = zoneFillColour("forbidden");
    const unknown = zoneFillColour("unknown");
    expect(free.toLowerCase()).toBe("#15803d");
    expect(paid).not.toBe(free);
    expect(forbidden).not.toBe(free);
    expect(unknown).not.toBe(free);
    expect(new Set([free, paid, forbidden, unknown]).size).toBe(4);
  });

  it("never paints unknown hours green", () => {
    const status = zoneMapStatus(
      unknownHours,
      "2026-12-26T11:00:00+01:00",
      rules,
      car,
    );
    expect(status).toBe("unknown");
    expect(zoneFillColour(status)).not.toBe(zoneFillColour("free"));
  });
});
