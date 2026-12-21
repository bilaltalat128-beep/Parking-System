import { describe, expect, it } from 'vitest';
import { loadRules, parseRules } from '../src/rules';

describe('rules.json validation', () => {
  it('loads and validates data/rules.json cleanly', () => {
    const rules = loadRules();
    expect(rules.metadata.city).toBe('Vienna');
    expect(rules.metadata.timezone).toBe('Europe/Vienna');
    expect(rules.rules.tariff_2026.value.pricePerBlockEur).toBe(1.7);
    expect(rules.rules.zone_citywide.value.maxStayMin).toBe(120);
    expect(rules.rules.zone_shopping_street.value.maxStayMin).toBe(90);
    expect(rules.rules.resident_permit_parkpickerl.value.recommendToVisitors).toBe(false);
  });

  it('rejects missing metadata fields on a rule record', () => {
    const broken = structuredClone(loadRules()) as Record<string, unknown>;
    const rulesObj = broken.rules as Record<string, Record<string, unknown>>;
    delete rulesObj.tariff_2026.source_url;
    expect(() => parseRules(broken)).toThrow();
  });

  it('keeps unverified rules explicitly marked verified=false', () => {
    const rules = loadRules();
    expect(rules.rules.park_and_ride.verified).toBe(false);
    expect(rules.rules.park_and_ride.value.dailyRateEur).toBeNull();
    expect(rules.rules.max_stay_counting_assumption.verified).toBe(false);
  });
});
