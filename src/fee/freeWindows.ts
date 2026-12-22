import type { FeeVehicle } from "./index.ts";
import type { Place, RulesData, ZoneRule } from "../types.ts";

export type FreeWindow =
  | { kind: "span"; start: string; end: string }
  | { kind: "all_weekend" }
  | { kind: "all_day"; day: number }
  | { kind: "day_span"; day: number; start: string; end: string }
  | { kind: "day_from"; day: number; time: string };

export type FreeWindowsResult = {
  status: "known" | "unknown";
  windows: FreeWindow[];
};

const WEEKDAYS = [1, 2, 3, 4, 5];

function parseHm(value: string): number {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function formatHm(minutes: number): string {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  const hour = Math.floor(wrapped / 60);
  const minute = wrapped % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function streetWindowsUnknown(vehicle: FeeVehicle): boolean {
  return (
    vehicle.class === "motorcycle" ||
    vehicle.powertrain === "electric" ||
    vehicle.disabledPermit === true
  );
}

function zoneIsVerified(zone: ZoneRule | undefined): zone is ZoneRule {
  return Boolean(zone?.paid_windows && zone.source_url && zone.last_verified);
}

function paidIntervals(zone: ZoneRule, day: number): { start: number; end: number }[] {
  return (zone.paid_windows ?? [])
    .filter((window) => window.days.includes(day))
    .map((window) => ({
      start: parseHm(window.start),
      end: parseHm(window.end),
    }))
    .sort((a, b) => a.start - b.start);
}

function freeIntervals(zone: ZoneRule, day: number): { start: number; end: number }[] {
  const paid = paidIntervals(zone, day);
  if (paid.length === 0) {
    return [{ start: 0, end: 1440 }];
  }
  const free: { start: number; end: number }[] = [];
  let cursor = 0;
  for (const window of paid) {
    if (window.start > cursor) {
      free.push({ start: cursor, end: window.start });
    }
    cursor = Math.max(cursor, window.end);
  }
  if (cursor < 1440) {
    free.push({ start: cursor, end: 1440 });
  }
  return free;
}

function sameIntervals(
  left: { start: number; end: number }[],
  right: { start: number; end: number }[],
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (interval, index) =>
        interval.start === right[index]?.start && interval.end === right[index]?.end,
    )
  );
}

function weekdayOvernightSpan(zone: ZoneRule): FreeWindow | null {
  const first = freeIntervals(zone, WEEKDAYS[0]);
  if (!WEEKDAYS.every((day) => sameIntervals(freeIntervals(zone, day), first))) {
    return null;
  }
  const evening = first.find((interval) => interval.end === 1440);
  const morning = first.find((interval) => interval.start === 0);
  if (!evening || !morning || first.length !== 2) {
    return null;
  }
  return {
    kind: "span",
    start: formatHm(evening.start),
    end: formatHm(morning.end),
  };
}

function weekendFullyFree(zone: ZoneRule): boolean {
  return [6, 0].every((day) => {
    const free = freeIntervals(zone, day);
    return free.length === 1 && free[0]?.start === 0 && free[0]?.end === 1440;
  });
}

function dayWindows(zone: ZoneRule, day: number): FreeWindow[] {
  const free = freeIntervals(zone, day);
  if (free.length === 1 && free[0]?.start === 0 && free[0]?.end === 1440) {
    return [{ kind: "all_day", day }];
  }
  const windows: FreeWindow[] = [];
  for (const interval of free) {
    if (interval.start === 0 && interval.end < 1440) {
      windows.push({
        kind: "day_span",
        day,
        start: formatHm(interval.start),
        end: formatHm(interval.end),
      });
    } else if (interval.end === 1440 && interval.start > 0) {
      windows.push({
        kind: "day_from",
        day,
        time: formatHm(interval.start),
      });
    } else {
      windows.push({
        kind: "day_span",
        day,
        start: formatHm(interval.start),
        end: formatHm(interval.end),
      });
    }
  }
  return windows;
}

export function freeTimeWindows(
  place: Place,
  rules: RulesData,
  vehicle: FeeVehicle,
): FreeWindowsResult {
  if (streetWindowsUnknown(vehicle)) {
    return { status: "unknown", windows: [] };
  }
  if (place.resident_only === true || place.tariff_type.startsWith("demo_")) {
    return { status: "unknown", windows: [] };
  }

  const zone = rules.zones[place.tariff_type];
  if (!zoneIsVerified(zone) || zone.free_outside_paid_windows !== true) {
    return { status: "unknown", windows: [] };
  }

  const windows: FreeWindow[] = [];
  const overnight = weekdayOvernightSpan(zone);
  if (overnight) {
    windows.push(overnight);
  } else {
    for (const day of WEEKDAYS) {
      windows.push(...dayWindows(zone, day));
    }
  }

  if (weekendFullyFree(zone)) {
    windows.push({ kind: "all_weekend" });
  } else {
    windows.push(...dayWindows(zone, 6), ...dayWindows(zone, 0));
  }

  if (windows.length === 0) {
    return { status: "unknown", windows: [] };
  }
  return { status: "known", windows };
}

const DAY_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_DE = [
  "Sonntag",
  "Montag",
  "Dienstag",
  "Mittwoch",
  "Donnerstag",
  "Freitag",
  "Samstag",
];

export function formatFreeWindow(
  window: FreeWindow,
  language: "en" | "de",
): string {
  const days = language === "de" ? DAY_DE : DAY_EN;
  if (window.kind === "span") {
    return language === "de"
      ? `Kostenlos ${window.start}–${window.end}`
      : `Free ${window.start}–${window.end}`;
  }
  if (window.kind === "all_weekend") {
    return language === "de" ? "Am Wochenende kostenlos" : "Free all weekend";
  }
  if (window.kind === "all_day") {
    return language === "de"
      ? `${days[window.day]} ganztägig kostenlos`
      : `Free all ${days[window.day]}`;
  }
  if (window.kind === "day_from") {
    return language === "de"
      ? `${days[window.day]} kostenlos ab ${window.time}`
      : `Free ${days[window.day]} from ${window.time}`;
  }
  return language === "de"
    ? `${days[window.day]} kostenlos ${window.start}–${window.end}`
    : `Free ${days[window.day]} ${window.start}–${window.end}`;
}
