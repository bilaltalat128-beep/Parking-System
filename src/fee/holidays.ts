import type { RulesFile } from '../rules';

export interface HolidayMatch {
  dateKey: string;
  nameEn: string;
  nameDe: string;
}

/**
 * Anonymous Gregorian Easter algorithm returning UTC midnight Date for Easter Sunday.
 */
export function getEasterSundayUtc(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=March, 4=April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

const yearCache = new Map<string, Map<number, Map<string, HolidayMatch>>>();

export function getAustrianPublicHoliday(
  dateKey: string,
  rules: RulesFile,
): HolidayMatch | null {
  const holidayRule = rules.rules.austrian_public_holidays;
  let perRulesCache = yearCache.get(holidayRule.last_verified);
  if (!perRulesCache) {
    perRulesCache = new Map();
    yearCache.set(holidayRule.last_verified, perRulesCache);
  }

  const year = Number(dateKey.slice(0, 4));
  let map = perRulesCache.get(year);
  if (!map) {
    map = new Map<string, HolidayMatch>();
    for (const fixed of holidayRule.value.fixed) {
      const key = `${year}-${pad2(fixed.month)}-${pad2(fixed.day)}`;
      map.set(key, { dateKey: key, nameEn: fixed.nameEn, nameDe: fixed.nameDe });
    }
    const easter = getEasterSundayUtc(year);
    for (const rel of holidayRule.value.easterOffsets) {
      const dt = new Date(easter.getTime() + rel.offsetDays * 86_400_000);
      const key = `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
      map.set(key, { dateKey: key, nameEn: rel.nameEn, nameDe: rel.nameDe });
    }
    perRulesCache.set(year, map);
  }

  return map.get(dateKey) ?? null;
}
