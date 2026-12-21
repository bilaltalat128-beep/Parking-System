import { getAustrianPublicHoliday, getViennaParts, parseHHMMToMinutes } from '../fee';
import type { RulesFile, TimedZoneRule } from '../rules';

export interface TimelineSegment {
  startMin: number; // 0..1440
  endMin: number; // 0..1440
}

export interface DayTimelineData {
  paidWindows: TimelineSegment[];
  stayStartMin: number;
  stayEndMin: number;
  stayOverflowsDay: boolean;
  freeFromLabel: string | null;
  nextPaidLabelEn: string | null;
  nextPaidLabelDe: string | null;
  isHoliday: boolean;
}

const WEEKDAYS_EN = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const WEEKDAYS_DE = [
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
  'Sonntag',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatHHMM(minutesOfDay: number): string {
  const h = Math.floor(minutesOfDay / 60);
  const m = minutesOfDay % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

function getZoneRule(zoneType: 'normal' | 'shopping_street', rules: RulesFile): TimedZoneRule {
  return zoneType === 'shopping_street'
    ? rules.rules.zone_shopping_street
    : rules.rules.zone_citywide;
}

function getWindowsForDay(
  weekday: number,
  dateKey: string,
  rule: TimedZoneRule,
  rules: RulesFile,
): { windows: TimelineSegment[]; isHoliday: boolean } {
  const isHoliday =
    rule.value.excludePublicHolidays && getAustrianPublicHoliday(dateKey, rules) !== null;

  if (isHoliday) {
    return { windows: [], isHoliday: true };
  }

  const windows: TimelineSegment[] = [];
  for (const w of rule.value.windows) {
    if (w.days.includes(weekday)) {
      windows.push({
        startMin: parseHHMMToMinutes(w.start),
        endMin: parseHHMMToMinutes(w.end),
      });
    }
  }
  windows.sort((a, b) => a.startMin - b.startMin);
  return { windows, isHoliday: false };
}

/**
 * Find the next paid window start after `fromDate` (searches up to 14 days ahead)
 * strictly from `rules.json` windows and Austrian public holidays.
 */
export function findNextPaidWindow(
  zoneType: 'normal' | 'shopping_street',
  fromDate: Date,
  rules: RulesFile,
): { en: string; de: string } | null {
  const rule = getZoneRule(zoneType, rules);
  const startParts = getViennaParts(fromDate);

  for (let dayOffset = 0; dayOffset < 14; dayOffset++) {
    const probe = new Date(fromDate.getTime() + dayOffset * 86_400_000);
    const parts = getViennaParts(probe);
    const { windows } = getWindowsForDay(parts.weekday, parts.dateKey, rule, rules);

    for (const w of windows) {
      if (dayOffset === 0 && w.startMin <= startParts.minutesOfDay) {
        continue;
      }
      const timeStr = formatHHMM(w.startMin);
      if (dayOffset === 0) {
        return {
          en: `today ${timeStr}`,
          de: `heute ${timeStr}`,
        };
      }
      if (dayOffset === 1) {
        return {
          en: `tomorrow ${timeStr}`,
          de: `morgen ${timeStr}`,
        };
      }
      const dayEn = WEEKDAYS_EN[parts.weekday - 1];
      const dayDe = WEEKDAYS_DE[parts.weekday - 1];
      return {
        en: `${dayEn} ${timeStr}`,
        de: `${dayDe} ${timeStr}`,
      };
    }
  }

  return null;
}

export function buildDayTimeline(
  zoneType: 'normal' | 'shopping_street',
  arrival: Date,
  durationMin: number,
  rules: RulesFile,
): DayTimelineData {
  const rule = getZoneRule(zoneType, rules);
  const local = getViennaParts(arrival);
  const { windows, isHoliday } = getWindowsForDay(local.weekday, local.dateKey, rule, rules);

  const stayStartMin = local.minutesOfDay;
  const rawEndMin = stayStartMin + durationMin;
  const stayEndMin = Math.min(1440, rawEndMin);
  const stayOverflowsDay = rawEndMin > 1440;

  let freeFromLabel: string | null = null;
  for (const w of windows) {
    if (local.minutesOfDay < w.endMin) {
      freeFromLabel = formatHHMM(w.endMin);
      break;
    }
  }

  const next = findNextPaidWindow(zoneType, arrival, rules);

  return {
    paidWindows: windows,
    stayStartMin,
    stayEndMin,
    stayOverflowsDay,
    freeFromLabel,
    nextPaidLabelEn: next?.en ?? null,
    nextPaidLabelDe: next?.de ?? null,
    isHoliday,
  };
}
