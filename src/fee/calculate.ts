import { loadRules, type RulesFile, type TimedZoneRule } from '../rules';
import { getAustrianPublicHoliday } from './holidays';
import {
  formatViennaHHMM,
  formatViennaIso,
  getViennaParts,
  parseHHMMToMinutes,
} from './viennaTime';

export type ZoneType = 'normal' | 'shopping_street' | 'resident_only' | 'unknown';

export interface ZoneClassification {
  zoneType: ZoneType;
  district?: number;
  zoneLabel?: string;
  /** Optional local WFS exception (e.g., 22nd district special street times) */
  customTimeText?: string;
  nearbyResidentBay?: { address: string; distanceM: number };
  source?: 'wfs' | 'manual' | 'outside';
}

export type LocationInput = ZoneClassification | { lat: number; lng: number };

export type ParkingStatus = 'free' | 'paid' | 'forbidden' | 'unknown';

export interface PaymentOption {
  id: string;
  name: string;
  summaryEn: string;
  summaryDe: string;
  verified: boolean;
  sourceUrl: string;
}

export interface RuleReference {
  id: string;
  sourceUrl: string;
  validFrom: string;
  lastVerified: string;
  verified: boolean;
}

export interface ParkingWarning {
  code: string;
  message: string;
  messageDe: string;
  verified?: boolean;
}

export interface ParkingResult {
  status: ParkingStatus;
  zoneType: ZoneType;
  maxStayMin: number | null;
  feeEur: number | null;
  paidMinutes: number;
  paidFrom: string | null;
  paidUntil: string | null;
  howToPay: PaymentOption[];
  rulesUsed: RuleReference[];
  warnings: ParkingWarning[];
  explanation: {
    en: string;
    de: string;
  };
}

export type ZoneResolverFn = (lat: number, lng: number) => ZoneClassification;

const defaultZoneResolver: ZoneResolverFn = () => ({
  zoneType: 'unknown',
  source: 'outside',
});

let registeredZoneResolver: ZoneResolverFn = defaultZoneResolver;

export function registerZoneResolver(resolver: ZoneResolverFn): void {
  registeredZoneResolver = resolver;
}

function toRuleRef(rule: {
  id: string;
  source_url: string;
  valid_from: string;
  last_verified: string;
  verified: boolean;
}): RuleReference {
  return {
    id: rule.id,
    sourceUrl: rule.source_url,
    validFrom: rule.valid_from,
    lastVerified: rule.last_verified,
    verified: rule.verified,
  };
}

function isZoneClassification(input: LocationInput): input is ZoneClassification {
  return 'zoneType' in input;
}

function isInsideTimedWindow(
  weekday: number,
  minutesOfDay: number,
  rule: TimedZoneRule,
): boolean {
  for (const w of rule.value.windows) {
    if (!w.days.includes(weekday)) continue;
    const startMin = parseHHMMToMinutes(w.start);
    const endMin = parseHHMMToMinutes(w.end);
    if (minutesOfDay >= startMin && minutesOfDay < endMin) {
      return true;
    }
  }
  return false;
}

function buildPaymentOptions(rules: RulesFile): PaymentOption[] {
  const payRule = rules.rules.payment_no_meters;
  const options: PaymentOption[] = [
    {
      id: 'paper_voucher',
      name: 'Paper parking voucher (Parkschein)',
      summaryEn: payRule.value.paperVoucherOutletsEn,
      summaryDe: payRule.value.paperVoucherOutletsDe,
      verified: payRule.verified,
      sourceUrl: payRule.source_url,
    },
  ];
  for (const app of payRule.value.digitalApps) {
    options.push({
      id: app.id,
      name: app.name,
      summaryEn: app.summaryEn,
      summaryDe: app.summaryDe,
      verified: app.verified,
      sourceUrl: app.source_url,
    });
  }
  return options;
}

export function calculate(
  location: LocationInput,
  arrival: Date,
  durationMin: number,
  rules: RulesFile = loadRules(),
  zoneResolver: ZoneResolverFn = registeredZoneResolver,
): ParkingResult {
  const zone: ZoneClassification = isZoneClassification(location)
    ? location
    : zoneResolver(location.lat, location.lng);

  if (durationMin < 0 || !Number.isFinite(durationMin)) {
    throw new Error(`Invalid durationMin: ${durationMin}`);
  }

  const roundedDurationMin = Math.round(durationMin);

  if (zone.zoneType === 'unknown') {
    const customDetailEn = zone.customTimeText
      ? ` City geodata lists a local exception (${zone.customTimeText}) not covered by standard citywide rules.`
      : '';
    const customDetailDe = zone.customTimeText
      ? ` Die Geodaten verzeichnen hier eine lokale Sonderregelung (${zone.customTimeText}).`
      : '';

    return {
      status: 'unknown',
      zoneType: 'unknown',
      maxStayMin: null,
      feeEur: null,
      paidMinutes: 0,
      paidFrom: null,
      paidUntil: null,
      howToPay: [],
      rulesUsed: [],
      warnings: [
        {
          code: 'UNKNOWN_ZONE',
          message: `Unknown – check the signs.${customDetailEn || ' Location is outside verified standard Vienna parking zone rules.'}`,
          messageDe: `Unbekannt – Schilder vor Ort prüfen.${customDetailDe || ' Standort liegt außerhalb der verifizierten Standard-Zonenregeln.'}`,
        },
        ...(zone.nearbyResidentBay
          ? [
              {
                code: 'NEARBY_RESIDENT_BAY',
                message: `Resident-only bays (Anrainerparkplätze) are ~${zone.nearbyResidentBay.distanceM} m away (${zone.nearbyResidentBay.address}) — check curb signs.`,
                messageDe: `Anrainerparkplätze befinden sich ca. ${zone.nearbyResidentBay.distanceM} m entfernt (${zone.nearbyResidentBay.address}) – Schilder beachten.`,
              },
            ]
          : []),
      ],
      explanation: {
        en: `Unknown – check the signs.${customDetailEn || ' This location could not be matched to a verified Vienna parking zone.'}`,
        de: `Unbekannt – Schilder prüfen.${customDetailDe || ' Dieser Standort konnte keiner verifizierten Wiener Parkzone zugeordnet werden.'}`,
      },
    };
  }

  if (zone.zoneType === 'resident_only') {
    const resRule = rules.rules.zone_resident_only;
    if (!resRule.verified) {
      return {
        status: 'unknown',
        zoneType: 'resident_only',
        maxStayMin: null,
        feeEur: null,
        paidMinutes: 0,
        paidFrom: null,
        paidUntil: null,
        howToPay: [],
        rulesUsed: [toRuleRef(resRule)],
        warnings: [
          {
            code: 'UNVERIFIED_RULE',
            message: 'Unknown – check the signs. Resident zone rule is not verified.',
            messageDe: 'Unbekannt – Schilder prüfen. Anrainerzonen-Regel ist nicht verifiziert.',
            verified: false,
          },
        ],
        explanation: {
          en: 'Unknown – check the signs.',
          de: 'Unbekannt – Schilder vor Ort prüfen.',
        },
      };
    }

    return {
      status: 'forbidden',
      zoneType: 'resident_only',
      maxStayMin: 0,
      feeEur: null,
      paidMinutes: 0,
      paidFrom: null,
      paidUntil: null,
      howToPay: [],
      rulesUsed: [toRuleRef(resRule)],
      warnings: [
        {
          code: 'RESIDENT_ONLY_BAN',
          message: 'Resident-only bay: parking without a valid resident permit is forbidden at all times (including weekends and holidays).',
          messageDe: 'Anrainerparkplatz: Parken ohne gültiges Parkpickerl ist jederzeit verboten (auch am Wochenende und an Feiertagen).',
        },
      ],
      explanation: {
        en: 'Parking is forbidden for visitors here, even on weekends or with a parking voucher. Only residents with a matching permit may park.',
        de: 'Hier gilt ein Parkverbot für Besucherinnen und Besucher – auch am Wochenende oder mit Parkschein. Nur mit gültigem Anrainer-Parkpickerl erlaubt.',
      },
    };
  }

  const zoneRule =
    zone.zoneType === 'shopping_street'
      ? rules.rules.zone_shopping_street
      : rules.rules.zone_citywide;
  const tariffRule = rules.rules.tariff_2026;
  const holidayRule = rules.rules.austrian_public_holidays;
  const payRule = rules.rules.payment_no_meters;
  const maxStayAssumption = rules.rules.max_stay_counting_assumption;

  if (!zoneRule.verified || !tariffRule.verified || !holidayRule.verified) {
    return {
      status: 'unknown',
      zoneType: zone.zoneType,
      maxStayMin: null,
      feeEur: null,
      paidMinutes: 0,
      paidFrom: null,
      paidUntil: null,
      howToPay: [],
      rulesUsed: [toRuleRef(zoneRule), toRuleRef(tariffRule), toRuleRef(holidayRule)],
      warnings: [
        {
          code: 'UNVERIFIED_RULE',
          message: 'Unknown – check the signs. One or more applicable rules are not verified.',
          messageDe: 'Unbekannt – Schilder prüfen. Mindestens eine Regel ist nicht verifiziert.',
          verified: false,
        },
      ],
      explanation: {
        en: 'Unknown – check the signs.',
        de: 'Unbekannt – Schilder vor Ort prüfen.',
      },
    };
  }

  const warnings: ParkingWarning[] = [];
  const rulesUsed: RuleReference[] = [toRuleRef(zoneRule), toRuleRef(holidayRule)];

  if (zone.customTimeText) {
    warnings.push({
      code: 'LOCAL_ZONE_EXCEPTION',
      message: `Local signage note from city geodata: ${zone.customTimeText}. Street signs are legally decisive.`,
      messageDe: `Lokaler Hinweis aus den Geodaten: ${zone.customTimeText}. Maßgeblich sind die Schilder vor Ort.`,
    });
  }

  if (zone.nearbyResidentBay) {
    warnings.push({
      code: 'NEARBY_RESIDENT_BAY',
      message: `Resident-only bays (Anrainerparkplätze) are ~${zone.nearbyResidentBay.distanceM} m away (${zone.nearbyResidentBay.address}) — do not park in marked resident bays.`,
      messageDe: `Anrainerparkplätze sind ca. ${zone.nearbyResidentBay.distanceM} m entfernt (${zone.nearbyResidentBay.address}) – nicht auf markierten Anrainerplätzen parken.`,
    });
  }

  const arrivalMs = arrival.getTime();
  let paidMinutes = 0;
  let firstPaidDate: Date | null = null;
  let lastPaidEndDate: Date | null = null;
  let hadHolidayMinutes = false;
  let hadPreWindowFreeMinutes = false;
  let holidayLabel: { en: string; de: string } | null = null;

  for (let m = 0; m < roundedDurationMin; m++) {
    const instant = new Date(arrivalMs + m * 60_000);
    const local = getViennaParts(instant);
    const holiday = zoneRule.value.excludePublicHolidays
      ? getAustrianPublicHoliday(local.dateKey, rules)
      : null;

    if (holiday) {
      hadHolidayMinutes = true;
      holidayLabel = { en: holiday.nameEn, de: holiday.nameDe };
      continue;
    }

    if (isInsideTimedWindow(local.weekday, local.minutesOfDay, zoneRule)) {
      paidMinutes += 1;
      if (!firstPaidDate) {
        firstPaidDate = instant;
      }
      lastPaidEndDate = new Date(instant.getTime() + 60_000);
    } else if (paidMinutes === 0) {
      hadPreWindowFreeMinutes = true;
    }
  }

  // Case 1: Zero minutes inside any paid window -> free
  if (paidMinutes === 0) {
    const reasonEn = hadHolidayMinutes && holidayLabel
      ? `Free because of Austrian public holiday (${holidayLabel.en}).`
      : 'Free outside active short-term parking hours.';
    const reasonDe = hadHolidayMinutes && holidayLabel
      ? `Kostenlos wegen gesetzlichem Feiertag (${holidayLabel.de}).`
      : 'Kostenlos außerhalb der gebührenpflichtigen Kurzparkzeiten.';

    return {
      status: 'free',
      zoneType: zone.zoneType,
      maxStayMin: null,
      feeEur: 0,
      paidMinutes: 0,
      paidFrom: null,
      paidUntil: null,
      howToPay: [],
      rulesUsed,
      warnings,
      explanation: {
        en: `${reasonEn} No parking voucher needed during this period.`,
        de: `${reasonDe} In diesem Zeitraum ist kein Parkschein erforderlich.`,
      },
    };
  }

  rulesUsed.push(toRuleRef(tariffRule));

  const maxStayMin = zoneRule.value.maxStayMin;

  if (hadPreWindowFreeMinutes) {
    rulesUsed.push(toRuleRef(maxStayAssumption));
    warnings.push({
      code: 'MAX_STAY_ASSUMPTION_VERIFY',
      message:
        maxStayAssumption.verify_note ??
        '[VERIFY] Fee counts only minutes inside paid hours; confirm locally whether pre-window time counts toward max stay.',
      messageDe:
        '[VERIFY] Gebühr zählt nur Minuten innerhalb der Kurzparkzeit; vor Ort prüfen, ob Zeit vor Beginn der Zone auf die Höchstparkdauer angerechnet wird.',
      verified: maxStayAssumption.verified,
    });
  }

  // Case 2: 1..15 minutes inside paid window -> free (requires free 15-min voucher)
  if (paidMinutes <= tariffRule.value.freeMinutesMax) {
    rulesUsed.push(toRuleRef(payRule));
    return {
      status: 'free',
      zoneType: zone.zoneType,
      maxStayMin,
      feeEur: 0,
      paidMinutes,
      paidFrom: firstPaidDate ? formatViennaIso(firstPaidDate) : null,
      paidUntil: lastPaidEndDate ? formatViennaIso(lastPaidEndDate) : null,
      howToPay: buildPaymentOptions(rules),
      rulesUsed,
      warnings: [
        ...warnings,
        {
          code: 'FREE_VOUCHER_REQUIRED',
          message: `Up to ${tariffRule.value.freeMinutesMax} minutes is free, but you must still display a free 15-min paper voucher or start a free 15-min digital ticket (cannot be combined directly with a paid ticket).`,
          messageDe: `Bis zu ${tariffRule.value.freeMinutesMax} Minuten sind gratis, erfordern aber einen 15-Minuten-Gratis-Parkschein (Papier oder digital; nicht direkt mit einem bezahlten Schein kombinierbar).`,
        },
      ],
      explanation: {
        en: `${paidMinutes} min falls inside the paid window (${formatViennaHHMM(firstPaidDate!)}–${formatViennaHHMM(lastPaidEndDate!)}). Stays up to 15 paid minutes are €0.00 with a free 15-min voucher.`,
        de: `${paidMinutes} Min liegen in der Kurzparkzeit (${formatViennaHHMM(firstPaidDate!)}–${formatViennaHHMM(lastPaidEndDate!)}). Bis 15 Minuten gilt der kostenlose 15-Minuten-Parkschein (0,00 €).`,
      },
    };
  }

  // Case 3: > 15 paid minutes -> paid in 30-min blocks, capped at maxStayMin with warning
  rulesUsed.push(toRuleRef(payRule));

  let billableMinutes = paidMinutes;
  if (paidMinutes > maxStayMin) {
    billableMinutes = maxStayMin;
    warnings.push({
      code: 'EXCEEDS_MAX_STAY',
      message: `Requested stay (${paidMinutes} paid min) exceeds the ${maxStayMin / 60}h (${maxStayMin} min) maximum stay. Fee is capped at the maximum stay; use a garage or Park & Ride instead.`,
      messageDe: `Gewünschte Parkdauer (${paidMinutes} kostenpflichtige Min) überschreitet die Höchstparkdauer von ${maxStayMin / 60} Std. (${maxStayMin} Min). Gebühr ist auf das Maximum gedeckelt – bitte Garage oder Park & Ride nutzen.`,
    });
  }

  const blocks = Math.ceil(billableMinutes / tariffRule.value.blockMinutes);
  const feeEur = Number((blocks * tariffRule.value.pricePerBlockEur).toFixed(2));

  const windowLabelEn =
    zone.zoneType === 'shopping_street' ? 'shopping street zone' : 'short-term parking zone';
  const windowLabelDe =
    zone.zoneType === 'shopping_street' ? 'Geschäftsstraßen-Kurzparkzone' : 'Kurzparkzone';

  return {
    status: 'paid',
    zoneType: zone.zoneType,
    maxStayMin,
    feeEur,
    paidMinutes,
    paidFrom: firstPaidDate ? formatViennaIso(firstPaidDate) : null,
    paidUntil: lastPaidEndDate ? formatViennaIso(lastPaidEndDate) : null,
    howToPay: buildPaymentOptions(rules),
    rulesUsed,
    warnings,
    explanation: {
      en: `${paidMinutes} min inside the ${windowLabelEn} (${formatViennaHHMM(firstPaidDate!)}–${formatViennaHHMM(lastPaidEndDate!)}): ${blocks} × ${tariffRule.value.blockMinutes}-min block(s) at €${tariffRule.value.pricePerBlockEur.toFixed(2)} = €${feeEur.toFixed(2)}.`,
      de: `${paidMinutes} Min in der ${windowLabelDe} (${formatViennaHHMM(firstPaidDate!)}–${formatViennaHHMM(lastPaidEndDate!)}): ${blocks} × ${tariffRule.value.blockMinutes}-Min-Einheit(en) zu je ${tariffRule.value.pricePerBlockEur.toFixed(2)} € = ${feeEur.toFixed(2)} €.`,
    },
  };
}
