import { calculatePlaceFee } from "../fee/index.ts";
import type {
  FitStatus,
  MatchResult,
  Place,
  RankedResult,
  RankingConfig,
  RulesData,
  VehicleProfile,
} from "../types.ts";

function formatMetres(value: number): string {
  return value.toFixed(2);
}

function checkLimit(
  label: string,
  vehicleValue: number,
  limit: number | null,
  reasons: string[],
): "ok" | "over" | "unknown" {
  if (limit == null) {
    reasons.push(`${label} limit is unknown.`);
    return "unknown";
  }
  if (vehicleValue > limit) {
    reasons.push(
      `${label} limit ${formatMetres(limit)} m, your vehicle is ${formatMetres(vehicleValue)} m`,
    );
    return "over";
  }
  return "ok";
}

export function matchVehicle(vehicle: VehicleProfile, place: Place): MatchResult {
  const reasons: string[] = [];
  let failed = false;
  let unknown = false;
  const margins: number[] = [];

  const height = checkLimit("Height", vehicle.height_m, place.max_height_m, reasons);
  const width = checkLimit("Width", vehicle.width_m, place.max_width_m, reasons);
  const length = checkLimit("Length", vehicle.length_m, place.max_length_m, reasons);
  for (const result of [height, width, length]) {
    if (result === "over") failed = true;
    if (result === "unknown") unknown = true;
  }
  if (place.max_height_m != null) {
    margins.push(place.max_height_m - vehicle.height_m);
  }
  if (place.max_width_m != null) {
    margins.push(place.max_width_m - vehicle.width_m);
  }
  if (place.max_length_m != null) {
    margins.push(place.max_length_m - vehicle.length_m);
  }

  if (place.allowed_classes == null) {
    unknown = true;
    reasons.push("Allowed vehicle classes are unknown.");
  } else if (!place.allowed_classes.includes(vehicle.class)) {
    failed = true;
    reasons.push(`Vehicle class ${vehicle.class} is not allowed here.`);
  }

  if (place.ev_only == null) {
    unknown = true;
    reasons.push("EV-only status is unknown.");
  } else if (place.ev_only && vehicle.powertrain !== "electric") {
    failed = true;
    reasons.push("This bay is EV-only and the vehicle is not electric.");
  }

  if (place.ev_only === true) {
    if (place.ev_connectors == null) {
      unknown = true;
      reasons.push("EV connector types are unknown.");
    } else if (vehicle.evConnectors.length === 0) {
      unknown = true;
      reasons.push("Vehicle EV connector types are unknown.");
    } else {
      const overlap = vehicle.evConnectors.some((connector) =>
        place.ev_connectors?.includes(connector),
      );
      if (!overlap) {
        failed = true;
        reasons.push("EV connector types do not match this bay.");
      }
    }
  } else if (place.ev_connectors == null) {
    unknown = true;
    reasons.push("EV connector types are unknown.");
  }

  if (place.disabled_only == null) {
    unknown = true;
    reasons.push("Disabled-only status is unknown.");
  } else if (place.disabled_only && !vehicle.disabledPermit) {
    failed = true;
    reasons.push("This bay is disabled-only and no disabled permit is selected.");
  }

  if (place.resident_only == null) {
    unknown = true;
    reasons.push("Resident-only status is unknown.");
  } else if (place.resident_only) {
    const district = place.resident_district ?? null;
    if (vehicle.residentDistrict == null) {
      failed = true;
      reasons.push("This bay is resident-only and the vehicle is not a matching resident.");
    } else if (district == null) {
      unknown = true;
      reasons.push("Resident district for this bay is unknown.");
    } else if (vehicle.residentDistrict !== district) {
      failed = true;
      reasons.push("This bay is resident-only and the vehicle is not a matching resident.");
    }
  }

  let status: FitStatus = "fits";
  if (failed) {
    status = "does_not_fit";
  } else if (unknown) {
    status = "unknown";
  } else if (reasons.length === 0) {
    reasons.push("Vehicle size, class, and access rules fit this place.");
  }

  const positiveMargins = margins.filter((value) => value >= 0);
  const fitMargin =
    status === "fits" && positiveMargins.length > 0
      ? Math.min(...positiveMargins)
      : null;

  return { status, reasons, fit_margin_m: fitMargin };
}

const EARTH_M = 6_371_000;

export function distanceMetres(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(to.lat - from.lat);
  const dLng = toRad(to.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(to.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(a)));
}

function fitScore(status: FitStatus): number {
  if (status === "fits") return 1;
  if (status === "unknown") return 0.4;
  return 0;
}

export function rankPlaces(
  places: Place[],
  vehicle: VehicleProfile,
  origin: { lat: number; lng: number },
  arrival: string | Date,
  stayMinutes: number,
  rules: RulesData,
  ranking: RankingConfig,
): RankedResult[] {
  const ranked = places.map((place) => {
    const match = matchVehicle(vehicle, place);
    const fee = calculatePlaceFee(place, arrival, stayMinutes, rules, vehicle);
    const walk_m = distanceMetres(origin, place);
    const walk_min = Math.max(1, Math.round(walk_m / ranking.walking_speed_m_per_min));
    const walkScore = Math.max(
      0,
      1 - walk_m / ranking.max_walk_m_for_score,
    );
    const feeScore =
      fee.fee_eur == null
        ? 1 - ranking.unknown_fee_penalty
        : Math.max(0, 1 - fee.fee_eur / 10);
    const marginScore =
      match.fit_margin_m == null ? 0 : Math.min(1, match.fit_margin_m / 1);
    const weighted =
      ranking.weights.walking_distance * walkScore +
      ranking.weights.fee * feeScore +
      ranking.weights.fit_margin * marginScore;
    const score = fitScore(match.status) * 10 + weighted;
    const why = [
      `Walking distance about ${Math.round(walk_m)} m (weight ${ranking.weights.walking_distance}).`,
      fee.fee_eur == null
        ? `Fee is unknown (weight ${ranking.weights.fee}).`
        : `Fee EUR ${fee.fee_eur.toFixed(2)} (weight ${ranking.weights.fee}).`,
      match.fit_margin_m == null
        ? `Fit margin is unknown (weight ${ranking.weights.fit_margin}).`
        : `Fit margin ${match.fit_margin_m.toFixed(2)} m (weight ${ranking.weights.fit_margin}).`,
      `Fit status: ${match.status}.`,
    ];
    return { place, match, fee, walk_m, walk_min, score, why };
  });

  const order = ranking.fit_rank_order;
  ranked.sort((a, b) => {
    const fitDelta = order.indexOf(a.match.status) - order.indexOf(b.match.status);
    if (fitDelta !== 0) return fitDelta;
    return b.score - a.score;
  });
  return ranked;
}
