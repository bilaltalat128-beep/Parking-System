import type {
  FeeResult,
  Place,
  RulesData,
  VehicleProfile,
  ZoneRule,
} from "../types.ts";

export type FeeVehicle = Pick<
  VehicleProfile,
  "class" | "powertrain" | "disabledPermit"
> &
  Partial<Pick<VehicleProfile, "residentDistrict">>;

export type FeeInput = {
  arrival: string | Date;
  stayMinutes: number;
  zoneId: string;
  rules: RulesData;
  vehicle: FeeVehicle;
  isResident?: boolean;
  place?: Place;
};

type ViennaClock = {
  weekday: number;
  minutes: number;
};

const WEEKDAYS: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function roundEuro(value: number): number {
  return Math.round(value * 100) / 100;
}

function parseArrival(arrival: string | Date): Date {
  const date = arrival instanceof Date ? arrival : new Date(arrival);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid arrival time");
  }
  return date;
}

export function viennaClock(date: Date, timeZone: string): ViennaClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const lookup = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const weekday = WEEKDAYS[lookup.weekday ?? ""];
  const hour = Number(lookup.hour);
  const minute = Number(lookup.minute);
  return { weekday, minutes: hour * 60 + minute };
}

function parseHm(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

export type NextFree = {
  status: "now" | "at" | "unknown";
  time: string | null;
};

function isPaidMinute(zone: ZoneRule, clock: ViennaClock): boolean {
  if (!zone.paid_windows) {
    return false;
  }
  return zone.paid_windows.some((window) => {
    if (!window.days.includes(clock.weekday)) {
      return false;
    }
    const start = parseHm(window.start);
    const end = parseHm(window.end);
    return clock.minutes >= start && clock.minutes < end;
  });
}

function streetFeeFromPaidMinutes(
  paidMinutes: number,
  rules: RulesData,
): number {
  const tariff = rules.voucher_tariff;
  if (paidMinutes <= tariff.free_if_paid_minutes_lte) {
    return 0;
  }
  const blocks = Math.ceil(paidMinutes / tariff.block_minutes);
  return roundEuro(blocks * tariff.eur_per_block);
}

function unverifiedNote(rules: RulesData, id: string): string | undefined {
  return rules.unverified.find((item) => item.id === id)?.note;
}

function calculateStreetFee(input: FeeInput, zone: ZoneRule): FeeResult {
  const arrival = parseArrival(input.arrival);
  const warnings: string[] = [];
  const rulesUsed = [
    { id: zone.id, source_url: zone.source_url },
    {
      id: input.rules.voucher_tariff.id,
      source_url: input.rules.voucher_tariff.source_url,
    },
    {
      id: input.rules.street_payment.id,
      source_url: input.rules.street_payment.source_url,
    },
  ];

  if (input.rules.public_holidays.source_mentions_holidays) {
    warnings.push(
      "Public holidays are mentioned by the source, but the holiday list is [VERIFY] and is not applied.",
    );
  }

  if (input.vehicle.class === "motorcycle" || input.vehicle.powertrain === "electric") {
    return {
      status: "unknown",
      fee_eur: null,
      paid_from: null,
      paid_until: null,
      max_stay_min: zone.max_stay_min ?? null,
      warnings: [
        unverifiedNote(input.rules, "motorcycle_and_ev_fee") ??
          "Motorcycle and electric street fees are [VERIFY].",
      ],
      rules_used: rulesUsed,
      breakdown: ["Street fee is unknown for this vehicle until the rule is verified."],
    };
  }

  if (input.vehicle.disabledPermit) {
    return {
      status: "unknown",
      fee_eur: null,
      paid_from: null,
      paid_until: null,
      max_stay_min: zone.max_stay_min ?? null,
      warnings: [
        unverifiedNote(input.rules, "disabled_permit_treatment") ??
          "Disabled-permit fee treatment is [VERIFY].",
      ],
      rules_used: rulesUsed,
      breakdown: ["Street fee is unknown with a disabled permit until the rule is verified."],
    };
  }

  let paidMinutes = 0;
  let paidFrom: Date | null = null;
  let paidUntil: Date | null = null;
  let sawPaid = false;
  let sawFree = false;

  for (let offset = 0; offset < input.stayMinutes; offset += 1) {
    const instant = new Date(arrival.getTime() + offset * 60_000);
    const paid = isPaidMinute(zone, viennaClock(instant, input.rules.timezone));
    if (paid) {
      paidMinutes += 1;
      sawPaid = true;
      if (!paidFrom) {
        paidFrom = instant;
      }
      paidUntil = new Date(instant.getTime() + 60_000);
    } else {
      sawFree = true;
    }
  }

  if (zone.max_stay_min != null && input.stayMinutes > zone.max_stay_min) {
    warnings.push(
      `Stay of ${input.stayMinutes} minutes exceeds the maximum stay of ${zone.max_stay_min} minutes.`,
    );
    if (sawPaid && sawFree) {
      warnings.push(
        unverifiedNote(input.rules, "max_stay_across_window_boundaries") ??
          "How the maximum stay counts across window boundaries is [VERIFY].",
      );
    }
  }

  const fee = streetFeeFromPaidMinutes(paidMinutes, input.rules);
  const exactTicket = input.rules.voucher_tariff.table.some(
    (row) => row.minutes === paidMinutes,
  );
  if (paidMinutes > input.rules.voucher_tariff.free_if_paid_minutes_lte && !exactTicket) {
    warnings.push(
      unverifiedNote(input.rules, "voucher_combination_in_between") ??
        "Voucher combination for in-between durations is [VERIFY].",
    );
  }

  const status = fee === 0 ? "free" : "paid";
  const breakdown = [
    `Paid minutes inside the zone window: ${paidMinutes}.`,
    fee === 0
      ? "Fee is 0 because paid minutes are 15 or fewer, or the stay is outside paid hours."
      : `Fee uses 30-minute blocks at EUR ${input.rules.voucher_tariff.eur_per_block.toFixed(2)}.`,
  ];

  return {
    status,
    fee_eur: fee,
    paid_from: paidFrom ? paidFrom.toISOString() : null,
    paid_until: paidUntil ? paidUntil.toISOString() : null,
    max_stay_min: zone.max_stay_min ?? null,
    warnings,
    rules_used: rulesUsed,
    breakdown,
  };
}

function calculateDemoFacilityFee(input: FeeInput, place: Place): FeeResult {
  const details = place.tariff_details;
  if (place.tariff_type === "demo_garage_hourly") {
    const rate = Number(details.eur_per_started_hour);
    const hours = Math.max(1, Math.ceil(input.stayMinutes / 60));
    const fee = roundEuro(hours * rate);
    return {
      status: "paid",
      fee_eur: fee,
      paid_from: parseArrival(input.arrival).toISOString(),
      paid_until: new Date(
        parseArrival(input.arrival).getTime() + input.stayMinutes * 60_000,
      ).toISOString(),
      max_stay_min: null,
      warnings: ["DEMO DATA — this garage price is not a real tariff."],
      rules_used: [],
      breakdown: [
        `DEMO DATA: ${hours} started hour(s) × EUR ${rate.toFixed(2)}.`,
      ],
    };
  }

  if (place.tariff_type === "demo_park_and_ride_daily") {
    const rate = Number(details.eur_per_day);
    return {
      status: "paid",
      fee_eur: roundEuro(rate),
      paid_from: parseArrival(input.arrival).toISOString(),
      paid_until: new Date(
        parseArrival(input.arrival).getTime() + input.stayMinutes * 60_000,
      ).toISOString(),
      max_stay_min: null,
      warnings: [
        "DEMO DATA — Park and Ride prices are [VERIFY] in real life. This number is not a real tariff.",
      ],
      rules_used: [],
      breakdown: [`DEMO DATA: demo day price EUR ${rate.toFixed(2)}.`],
    };
  }

  return {
    status: "unknown",
    fee_eur: null,
    paid_from: null,
    paid_until: null,
    max_stay_min: null,
    warnings: ["No verified tariff is available for this place."],
    rules_used: [],
    breakdown: ["Fee unknown."],
  };
}

export function calculateFee(input: FeeInput): FeeResult {
  if (input.stayMinutes < 0) {
    throw new Error("Stay minutes must be zero or more");
  }

  if (input.zoneId === "resident_only") {
    const zone = input.rules.zones.resident_only;
    const resident = input.isResident === true;
    if (!resident) {
      return {
        status: "forbidden",
        fee_eur: null,
        paid_from: null,
        paid_until: null,
        max_stay_min: null,
        warnings: [
          "Resident-only bays are not allowed for non-residents at any time, including weekends and with a voucher.",
        ],
        rules_used: [{ id: zone.id, source_url: zone.source_url }],
        breakdown: ["Parking here is forbidden for non-residents."],
      };
    }
  }

  if (input.place && (input.place.tariff_type.startsWith("demo_"))) {
    return calculateDemoFacilityFee(input, input.place);
  }

  const zone = input.rules.zones[input.zoneId];
  if (!zone) {
    return {
      status: "unknown",
      fee_eur: null,
      paid_from: null,
      paid_until: null,
      max_stay_min: null,
      warnings: ["Zone rules are missing."],
      rules_used: [],
      breakdown: ["Fee unknown."],
    };
  }

  if (zone.id === "resident_only") {
    return {
      status: "unknown",
      fee_eur: null,
      paid_from: null,
      paid_until: null,
      max_stay_min: null,
      warnings: [
        "Resident parking fees for eligible residents are not part of this prototype.",
      ],
      rules_used: [{ id: zone.id, source_url: zone.source_url }],
      breakdown: ["Fee unknown for resident parking."],
    };
  }

  return calculateStreetFee(input, zone);
}

export function nextFreeTime(
  place: Place,
  arrival: string | Date,
  rules: RulesData,
  vehicle: FeeVehicle,
): NextFree {
  const fee = calculatePlaceFee(place, arrival, 60, rules, vehicle);
  if (fee.status === "unknown" || fee.status === "forbidden") {
    return { status: "unknown", time: null };
  }

  const zone = rules.zones[place.tariff_type];
  if (
    !zone?.paid_windows ||
    !zone.source_url ||
    !zone.last_verified ||
    place.tariff_type.startsWith("demo_")
  ) {
    return { status: "unknown", time: null };
  }

  const start = parseArrival(arrival);
  const clock = viennaClock(start, rules.timezone);
  if (!isPaidMinute(zone, clock)) {
    return { status: "now", time: null };
  }

  const currentWindow = zone.paid_windows.find((window) => {
    if (!window.days.includes(clock.weekday)) return false;
    const windowStart = parseHm(window.start);
    const windowEnd = parseHm(window.end);
    return clock.minutes >= windowStart && clock.minutes < windowEnd;
  });
  if (!currentWindow) {
    return { status: "unknown", time: null };
  }
  return { status: "at", time: currentWindow.end };
}

export function calculatePlaceFee(
  place: Place,
  arrival: string | Date,
  stayMinutes: number,
  rules: RulesData,
  vehicle: FeeVehicle,
): FeeResult {
  const isResident =
    place.resident_only === true &&
    vehicle.residentDistrict != null &&
    place.resident_district != null &&
    vehicle.residentDistrict === place.resident_district;

  if (place.resident_only === true && place.resident_district == null) {
    if (vehicle.residentDistrict == null) {
      return calculateFee({
        arrival,
        stayMinutes,
        zoneId: "resident_only",
        rules,
        vehicle,
        isResident: false,
        place,
      });
    }
    return {
      status: "unknown",
      fee_eur: null,
      paid_from: null,
      paid_until: null,
      max_stay_min: null,
      warnings: ["Resident district for this bay is unknown."],
      rules_used: [],
      breakdown: ["Fee unknown because the resident district is unknown."],
    };
  }

  if (place.resident_only === true && !isResident) {
    return calculateFee({
      arrival,
      stayMinutes,
      zoneId: "resident_only",
      rules,
      vehicle,
      isResident: false,
      place,
    });
  }

  return calculateFee({
    arrival,
    stayMinutes,
    zoneId: place.tariff_type,
    rules,
    vehicle,
    isResident,
    place,
  });
}
