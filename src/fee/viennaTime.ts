export interface ViennaLocalParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  weekday: number; // 1=Mon .. 7=Sun
  hour: number; // 0..23
  minute: number; // 0..59
  minutesOfDay: number; // 0..1439
  dateKey: string; // YYYY-MM-DD
}

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

const viennaFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Vienna',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function getViennaParts(date: Date): ViennaLocalParts {
  const parts = viennaFormatter.formatToParts(date);
  let year = 0;
  let month = 0;
  let day = 0;
  let weekday = 1;
  let hour = 0;
  let minute = 0;

  for (const part of parts) {
    switch (part.type) {
      case 'year':
        year = Number(part.value);
        break;
      case 'month':
        month = Number(part.value);
        break;
      case 'day':
        day = Number(part.value);
        break;
      case 'weekday':
        weekday = WEEKDAY_MAP[part.value] ?? 1;
        break;
      case 'hour': {
        const h = Number(part.value);
        hour = h === 24 ? 0 : h;
        break;
      }
      case 'minute':
        minute = Number(part.value);
        break;
    }
  }

  return {
    year,
    month,
    day,
    weekday,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
    dateKey: `${year}-${pad2(month)}-${pad2(day)}`,
  };
}

/**
 * Convert a Europe/Vienna local wall-clock time to a UTC Date instant.
 * Two-pass offset resolution handles CET/CEST transitions accurately.
 */
export function fromViennaWallTime(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  const p1 = getViennaParts(new Date(utcGuess));
  const asUtc1 = Date.UTC(p1.year, p1.month - 1, p1.day, p1.hour, p1.minute, 0, 0);
  const offset1 = asUtc1 - utcGuess;
  const candidate = utcGuess - offset1;

  const p2 = getViennaParts(new Date(candidate));
  const asUtc2 = Date.UTC(p2.year, p2.month - 1, p2.day, p2.hour, p2.minute, 0, 0);
  const offset2 = asUtc2 - candidate;

  return new Date(utcGuess - offset2);
}

/**
 * Parse "YYYY-MM-DDTHH:MM" (or "YYYY-MM-DD HH:MM") as Europe/Vienna wall time.
 */
export function parseViennaWallTime(isoLocal: string): Date {
  const match = isoLocal.trim().match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})$/);
  if (!match) {
    throw new Error(`Invalid Vienna local timestamp: "${isoLocal}". Expected YYYY-MM-DDTHH:MM`);
  }
  const [, y, m, d, hh, mm] = match;
  return fromViennaWallTime(Number(y), Number(m), Number(d), Number(hh), Number(mm));
}

export function getViennaOffsetMinutes(date: Date): number {
  const p = getViennaParts(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0);
  const roundedUtc = Math.floor(date.getTime() / 60_000) * 60_000;
  return Math.round((asUtc - roundedUtc) / 60_000);
}

export function formatViennaIso(date: Date): string {
  const p = getViennaParts(date);
  const offsetMin = getViennaOffsetMinutes(date);
  const sign = offsetMin >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMin);
  const offH = pad2(Math.floor(absOffset / 60));
  const offM = pad2(absOffset % 60);
  return `${p.dateKey}T${pad2(p.hour)}:${pad2(p.minute)}:00${sign}${offH}:${offM}`;
}

export function formatViennaHHMM(date: Date): string {
  const p = getViennaParts(date);
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

export function parseHHMMToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}
