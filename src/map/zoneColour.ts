import type { FeeVehicle } from "../fee/index.ts";
import { viennaClock } from "../fee/index.ts";
import { classifyTariff } from "../geodata/geo.ts";
import type { FeeStatus, RulesData, ZoneRule } from "../types.ts";

export type ZoneMapStatus = FeeStatus;

export type ZoneHours = {
  ZEITRAUM?: string | null;
  DAUER?: string | null;
};

export const ZONE_MAP_COLOURS: Record<ZoneMapStatus, string> = {
  free: "#15803D",
  paid: "#1F5FBF",
  forbidden: "#C81E1E",
  unknown: "#64748B",
};

type StreetFeature = {
  type: string;
  properties: Record<string, unknown> | null;
  geometry: unknown;
};

type StreetCollection = {
  type: string;
  features: StreetFeature[];
};

function parseHm(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function parseArrival(arrival: string | Date): Date | null {
  const date = arrival instanceof Date ? arrival : new Date(arrival);
  return Number.isNaN(date.getTime()) ? null : date;
}

function zoneHasVerifiedWindows(zone: ZoneRule | undefined): zone is ZoneRule {
  return Boolean(
    zone?.paid_windows && zone.source_url && zone.last_verified,
  );
}

function isPaidMinute(zone: ZoneRule, clock: { weekday: number; minutes: number }): boolean {
  if (!zone.paid_windows) return false;
  return zone.paid_windows.some((window) => {
    if (!window.days.includes(clock.weekday)) return false;
    const start = parseHm(window.start);
    const end = parseHm(window.end);
    return clock.minutes >= start && clock.minutes < end;
  });
}

function streetFeeUnknownForVehicle(vehicle: FeeVehicle): boolean {
  return (
    vehicle.class === "motorcycle" ||
    vehicle.powertrain === "electric" ||
    vehicle.disabledPermit === true
  );
}

export function zoneFillColour(status: ZoneMapStatus): string {
  return ZONE_MAP_COLOURS[status];
}

export function residentMapStatus(): ZoneMapStatus {
  return "forbidden";
}

export function zoneMapStatus(
  hours: ZoneHours,
  arrival: string | Date,
  rules: RulesData,
  vehicle: FeeVehicle,
): ZoneMapStatus {
  if (streetFeeUnknownForVehicle(vehicle)) {
    return "unknown";
  }

  const tariff = classifyTariff(hours.ZEITRAUM, hours.DAUER);
  if (tariff === "unknown") {
    return "unknown";
  }

  const zone = rules.zones[tariff];
  if (!zoneHasVerifiedWindows(zone)) {
    return "unknown";
  }

  const start = parseArrival(arrival);
  if (!start) {
    return "unknown";
  }

  return isPaidMinute(zone, viennaClock(start, rules.timezone))
    ? "paid"
    : "free";
}

function stampStatus(
  feature: StreetFeature,
  status: ZoneMapStatus,
): StreetFeature {
  return {
    ...feature,
    properties: {
      ...(feature.properties ?? {}),
      map_status: status,
    },
  };
}

export function paintStreetCollection(
  collection: StreetCollection,
  arrival: string | Date,
  rules: RulesData,
  vehicle: FeeVehicle,
): StreetCollection {
  return {
    ...collection,
    features: collection.features.map((feature) => {
      const properties = feature.properties ?? {};
      const status = zoneMapStatus(
        {
          ZEITRAUM:
            typeof properties.ZEITRAUM === "string" ? properties.ZEITRAUM : null,
          DAUER: typeof properties.DAUER === "string" ? properties.DAUER : null,
        },
        arrival,
        rules,
        vehicle,
      );
      return stampStatus(feature, status);
    }),
  };
}

export function paintResidentCollection(
  collection: StreetCollection,
): StreetCollection {
  return {
    ...collection,
    features: collection.features.map((feature) =>
      stampStatus(feature, residentMapStatus()),
    ),
  };
}

export const ZONE_FILL_COLOUR_EXPRESSION = [
  "match",
  ["get", "map_status"],
  "free",
  ZONE_MAP_COLOURS.free,
  "paid",
  ZONE_MAP_COLOURS.paid,
  "forbidden",
  ZONE_MAP_COLOURS.forbidden,
  ZONE_MAP_COLOURS.unknown,
] as const;
