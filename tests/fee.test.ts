import { describe, expect, it } from 'vitest';
import {
  calculate,
  getAustrianPublicHoliday,
  getViennaParts,
  parseViennaWallTime,
} from '../src/fee';
import { loadRules } from '../src/rules';

const NORMAL = { zoneType: 'normal' as const };
const SHOPPING = { zoneType: 'shopping_street' as const };
const RESIDENT = { zoneType: 'resident_only' as const };
const OUTSIDE = { zoneType: 'unknown' as const, source: 'outside' as const };

describe('Vienna parking fee calculator (Europe/Vienna)', () => {
  it('Tuesday 10:00, 60 min, normal zone -> paid, €3.40', () => {
    const res = calculate(NORMAL, parseViennaWallTime('2026-12-15T10:00'), 60);
    expect(res.status).toBe('paid');
    expect(res.feeEur).toBe(3.4);
    expect(res.maxStayMin).toBe(120);
    expect(res.paidFrom).toContain('10:00');
    expect(res.paidUntil).toContain('11:00');
    expect(res.howToPay.length).toBeGreaterThan(0);
    expect(res.rulesUsed.some((r) => r.id === 'tariff_2026')).toBe(true);
  });

  it('Tuesday 10:00, 120 min, normal zone -> paid, €6.80', () => {
    const res = calculate(NORMAL, parseViennaWallTime('2026-12-15T10:00'), 120);
    expect(res.status).toBe('paid');
    expect(res.feeEur).toBe(6.8);
    expect(res.warnings.some((w) => w.code === 'EXCEEDS_MAX_STAY')).toBe(false);
  });

  it('Tuesday 10:00, 15 min -> free (€0.00 with 15-min free voucher warning)', () => {
    const res = calculate(NORMAL, parseViennaWallTime('2026-12-15T10:00'), 15);
    expect(res.status).toBe('free');
    expect(res.feeEur).toBe(0);
    expect(res.paidMinutes).toBe(15);
    expect(res.warnings.some((w) => w.code === 'FREE_VOUCHER_REQUIRED')).toBe(true);
  });

  it('Tuesday 10:00, 150 min -> warning exceeds 2h max, capped at €6.80', () => {
    const res = calculate(NORMAL, parseViennaWallTime('2026-12-15T10:00'), 150);
    expect(res.status).toBe('paid');
    expect(res.feeEur).toBe(6.8);
    expect(res.maxStayMin).toBe(120);
    expect(res.warnings.some((w) => w.code === 'EXCEEDS_MAX_STAY')).toBe(true);
  });

  it('Tuesday 22:30, 60 min -> free', () => {
    const res = calculate(NORMAL, parseViennaWallTime('2026-12-15T22:30'), 60);
    expect(res.status).toBe('free');
    expect(res.feeEur).toBe(0);
    expect(res.paidMinutes).toBe(0);
  });

  it('21:59 vs 22:01 boundary on weekday normal zone', () => {
    // 21:59 for 30 min -> only 1 minute (21:59-22:00) inside paid window -> <=15 min -> free
    const at2159 = calculate(NORMAL, parseViennaWallTime('2026-12-15T21:59'), 30);
    expect(at2159.status).toBe('free');
    expect(at2159.paidMinutes).toBe(1);

    // 21:40 for 30 min -> 20 paid minutes (21:40-22:00) -> 1 block -> €1.70
    const at2140 = calculate(NORMAL, parseViennaWallTime('2026-12-15T21:40'), 30);
    expect(at2140.status).toBe('paid');
    expect(at2140.paidMinutes).toBe(20);
    expect(at2140.feeEur).toBe(1.7);

    // 22:01 for 30 min -> 0 paid minutes -> free
    const at2201 = calculate(NORMAL, parseViennaWallTime('2026-12-15T22:01'), 30);
    expect(at2201.status).toBe('free');
    expect(at2201.paidMinutes).toBe(0);
  });

  it('Tuesday 08:30, 60 min -> paid for 30 min inside window (€1.70) with [VERIFY] warning', () => {
    const res = calculate(NORMAL, parseViennaWallTime('2026-12-15T08:30'), 60);
    expect(res.status).toBe('paid');
    expect(res.paidMinutes).toBe(30);
    expect(res.feeEur).toBe(1.7);
    expect(res.paidFrom).toContain('09:00');
    expect(res.paidUntil).toContain('09:30');
    expect(res.warnings.some((w) => w.code === 'MAX_STAY_ASSUMPTION_VERIFY')).toBe(true);
  });

  it('Friday 21:30 vs Saturday 11:00 in normal zone', () => {
    const fri = calculate(NORMAL, parseViennaWallTime('2026-12-18T21:30'), 60);
    expect(fri.status).toBe('paid');
    expect(fri.paidMinutes).toBe(30);
    expect(fri.feeEur).toBe(1.7);

    const sat = calculate(NORMAL, parseViennaWallTime('2026-12-19T11:00'), 60);
    expect(sat.status).toBe('free');
    expect(sat.feeEur).toBe(0);
  });

  it('Saturday 10:00, shopping street, 90 min -> paid, €5.10', () => {
    const res = calculate(SHOPPING, parseViennaWallTime('2026-12-19T10:00'), 90);
    expect(res.status).toBe('paid');
    expect(res.feeEur).toBe(5.1);
    expect(res.maxStayMin).toBe(90);
  });

  it('Saturday 10:00, shopping street, 120 min -> warning exceeds 1.5h max, capped at €5.10', () => {
    const res = calculate(SHOPPING, parseViennaWallTime('2026-12-19T10:00'), 120);
    expect(res.status).toBe('paid');
    expect(res.feeEur).toBe(5.1);
    expect(res.maxStayMin).toBe(90);
    expect(res.warnings.some((w) => w.code === 'EXCEEDS_MAX_STAY')).toBe(true);
  });

  it('Monday public holiday 10:00 (Easter Monday 2026-04-06 & Whit Monday 2026-05-25) -> free', () => {
    const rules = loadRules();
    expect(getAustrianPublicHoliday('2026-04-06', rules)?.nameEn).toBe('Easter Monday');
    expect(getAustrianPublicHoliday('2026-05-25', rules)?.nameEn).toBe('Whit Monday');

    const easterMon = calculate(NORMAL, parseViennaWallTime('2026-04-06T10:00'), 60);
    expect(easterMon.status).toBe('free');
    expect(easterMon.feeEur).toBe(0);

    const whitMon = calculate(SHOPPING, parseViennaWallTime('2026-05-25T10:00'), 60);
    expect(whitMon.status).toBe('free');
    expect(whitMon.feeEur).toBe(0);
  });

  it('Dec 24 and Dec 31 on weekdays are NOT public holidays, Dec 25 is', () => {
    // 2026-12-24 is Thursday, 2026-12-25 is Friday, 2026-12-31 is Thursday
    const dec24 = calculate(NORMAL, parseViennaWallTime('2026-12-24T10:00'), 60);
    expect(dec24.status).toBe('paid');
    expect(dec24.feeEur).toBe(3.4);

    const dec25 = calculate(NORMAL, parseViennaWallTime('2026-12-25T10:00'), 60);
    expect(dec25.status).toBe('free');
    expect(dec25.feeEur).toBe(0);

    const dec31 = calculate(NORMAL, parseViennaWallTime('2026-12-31T10:00'), 60);
    expect(dec31.status).toBe('paid');
    expect(dec31.feeEur).toBe(3.4);
  });

  it('Any time, resident-only bay -> forbidden', () => {
    const weekday = calculate(RESIDENT, parseViennaWallTime('2026-12-15T10:00'), 60);
    expect(weekday.status).toBe('forbidden');
    expect(weekday.feeEur).toBeNull();

    const sunday = calculate(RESIDENT, parseViennaWallTime('2026-12-20T14:00'), 60);
    expect(sunday.status).toBe('forbidden');

    const holiday = calculate(RESIDENT, parseViennaWallTime('2026-12-25T14:00'), 60);
    expect(holiday.status).toBe('forbidden');
  });

  it('Location outside Vienna -> unknown', () => {
    const res = calculate(OUTSIDE, parseViennaWallTime('2026-12-15T10:00'), 60);
    expect(res.status).toBe('unknown');
    expect(res.feeEur).toBeNull();
  });

  it('Unverified core tariff rule -> unknown (never show a confident price)', () => {
    const unverified = structuredClone(loadRules());
    unverified.rules.tariff_2026.verified = false;
    const res = calculate(NORMAL, parseViennaWallTime('2026-12-15T10:00'), 60, unverified);
    expect(res.status).toBe('unknown');
    expect(res.feeEur).toBeNull();
  });

  it('Midnight boundaries: Sunday 23:30 into Monday, and Thursday 21:30 across midnight', () => {
    const sunNight = calculate(NORMAL, parseViennaWallTime('2026-12-20T23:30'), 120);
    expect(sunNight.status).toBe('free');
    expect(sunNight.paidMinutes).toBe(0);

    // Thursday 21:30 for 180 min -> 21:30-22:00 paid (30 min = €1.70), 22:00-00:30 free
    const thuMidnight = calculate(NORMAL, parseViennaWallTime('2026-12-17T21:30'), 180);
    expect(thuMidnight.status).toBe('paid');
    expect(thuMidnight.paidMinutes).toBe(30);
    expect(thuMidnight.feeEur).toBe(1.7);
  });

  it('DST spring-forward weekend (2026-03-28 / 2026-03-29) and fall-back weekend (2026-10-24 / 2026-10-25)', () => {
    // Spring-forward: Saturday 2026-03-28 shopping street 11:30 for 60 min -> 30 paid min -> €1.70
    const satBeforeSpring = calculate(SHOPPING, parseViennaWallTime('2026-03-28T11:30'), 60);
    expect(satBeforeSpring.status).toBe('paid');
    expect(satBeforeSpring.paidMinutes).toBe(30);
    expect(satBeforeSpring.feeEur).toBe(1.7);

    // Spring-forward Sunday 2026-03-29 01:30 CET + 120 min crosses 02:00->03:00 jump -> ends 04:30 CEST, free
    const springStart = parseViennaWallTime('2026-03-29T01:30');
    const springEndParts = getViennaParts(new Date(springStart.getTime() + 120 * 60_000));
    expect(springEndParts.hour).toBe(4);
    expect(springEndParts.minute).toBe(30);
    const springRes = calculate(NORMAL, springStart, 120);
    expect(springRes.status).toBe('free');

    // Fall-back Sunday 2026-10-25 01:30 CEST + 120 min crosses 03:00->02:00 repeat -> ends 02:30 CET, free
    const fallStart = parseViennaWallTime('2026-10-25T01:30');
    const fallEndParts = getViennaParts(new Date(fallStart.getTime() + 120 * 60_000));
    expect(fallEndParts.hour).toBe(2);
    expect(fallEndParts.minute).toBe(30);
    const fallRes = calculate(NORMAL, fallStart, 120);
    expect(fallRes.status).toBe('free');

    // Monday 2026-10-26 is Austrian National Day (public holiday) -> free!
    const oct26 = calculate(NORMAL, parseViennaWallTime('2026-10-26T10:00'), 60);
    expect(oct26.status).toBe('free');

    // Tuesday 2026-10-27 09:00 CET (after DST change) -> €3.40
    const oct27 = calculate(NORMAL, parseViennaWallTime('2026-10-27T09:00'), 60);
    expect(oct27.status).toBe('paid');
    expect(oct27.feeEur).toBe(3.4);
  });
});
