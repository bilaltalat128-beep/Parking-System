import { z } from 'zod';

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date');
const hhmmSchema = z.string().regex(/^\d{2}:\d{2}$/, 'Expected HH:MM time');
const urlSchema = z.string().url();

const baseRuleFields = {
  id: z.string().min(1),
  valid_from: isoDateSchema,
  source_url: urlSchema,
  last_verified: isoDateSchema,
  verified: z.boolean(),
  verify_note: z.string().optional(),
};

const timeWindowSchema = z.object({
  days: z.array(z.number().int().min(1).max(7)).min(1),
  start: hhmmSchema,
  end: hhmmSchema,
});

export const TariffRuleSchema = z.object({
  ...baseRuleFields,
  value: z.object({
    currency: z.literal('EUR'),
    freeMinutesMax: z.number().int().nonnegative(),
    blockMinutes: z.number().int().positive(),
    pricePerBlockEur: z.number().nonnegative(),
    freeRequiresVoucher: z.boolean(),
    cannotChainFreeWithPaid: z.boolean(),
    oldVoucherRateEurPer30Min: z.number().nonnegative(),
    oldVoucherExpiredAfter: isoDateSchema,
  }),
});

export const TimedZoneRuleSchema = z.object({
  ...baseRuleFields,
  value: z.object({
    zoneType: z.enum(['normal', 'shopping_street']),
    windows: z.array(timeWindowSchema).min(1),
    excludePublicHolidays: z.boolean(),
    maxStayMin: z.number().int().positive(),
  }),
});

export const ResidentZoneRuleSchema = z.object({
  ...baseRuleFields,
  value: z.object({
    zoneType: z.literal('resident_only'),
    allowedForNonResidents: z.boolean(),
    appliesWeekendsAndHolidays: z.boolean(),
  }),
});

export const HolidaysRuleSchema = z.object({
  ...baseRuleFields,
  value: z.object({
    fixed: z.array(
      z.object({
        month: z.number().int().min(1).max(12),
        day: z.number().int().min(1).max(31),
        nameEn: z.string().min(1),
        nameDe: z.string().min(1),
      }),
    ),
    easterOffsets: z.array(
      z.object({
        offsetDays: z.number().int(),
        nameEn: z.string().min(1),
        nameDe: z.string().min(1),
      }),
    ),
    notPublicHolidays: z.array(z.string()),
  }),
});

export const PaymentRuleSchema = z.object({
  ...baseRuleFields,
  value: z.object({
    noStreetMeters: z.boolean(),
    paperVoucherOutletsEn: z.string().min(1),
    paperVoucherOutletsDe: z.string().min(1),
    digitalApps: z.array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        summaryEn: z.string().min(1),
        summaryDe: z.string().min(1),
        verified: z.boolean(),
        source_url: urlSchema,
      }),
    ),
  }),
});

export const MaxStayAssumptionRuleSchema = z.object({
  ...baseRuleFields,
  value: z.object({
    countOnlyPaidWindowMinutes: z.boolean(),
  }),
});

export const ParkpickerlRuleSchema = z.object({
  ...baseRuleFields,
  value: z.object({
    annualFeeEur: z.number().positive(),
    residentsOnly: z.literal(true),
    recommendToVisitors: z.literal(false),
  }),
});

export const ParkAndRideRuleSchema = z.object({
  ...baseRuleFields,
  value: z.object({
    dailyRateEur: z.number().positive().nullable(),
    unverifiedReferenceRateEur: z.number().positive().optional(),
    exampleStations: z.array(z.string()),
  }),
});

export const RulesFileSchema = z.object({
  metadata: z.object({
    city: z.string().min(1),
    timezone: z.literal('Europe/Vienna'),
    last_verified: isoDateSchema,
    ogd_attribution: z.string().min(1),
    legal_disclaimer_en: z.string().min(1),
    legal_disclaimer_de: z.string().min(1),
  }),
  rules: z.object({
    tariff_2026: TariffRuleSchema,
    zone_citywide: TimedZoneRuleSchema,
    zone_shopping_street: TimedZoneRuleSchema,
    zone_resident_only: ResidentZoneRuleSchema,
    austrian_public_holidays: HolidaysRuleSchema,
    payment_no_meters: PaymentRuleSchema,
    max_stay_counting_assumption: MaxStayAssumptionRuleSchema,
    resident_permit_parkpickerl: ParkpickerlRuleSchema,
    park_and_ride: ParkAndRideRuleSchema,
  }),
});

export type RulesFile = z.infer<typeof RulesFileSchema>;
export type TimedZoneRule = z.infer<typeof TimedZoneRuleSchema>;
export type TimeWindow = z.infer<typeof timeWindowSchema>;
