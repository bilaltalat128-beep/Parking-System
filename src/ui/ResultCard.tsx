import type { ParkingResult, ZoneClassification } from '../fee';
import { loadRules } from '../rules';
import { UI_COPY, type Lang } from './i18n';
import { findNextPaidWindow } from './timelineHelper';

interface ResultCardProps {
  lang: Lang;
  result: ParkingResult;
  zone: ZoneClassification;
  arrivalDate: Date;
  locationLabel: string;
}

const EXACT_VOUCHER_MINUTES = new Set([30, 60, 90, 120]);

export function ResultCard({
  lang,
  result,
  zone,
  arrivalDate,
  locationLabel,
}: ResultCardProps) {
  const t = UI_COPY[lang];
  const rules = loadRules();
  const tariff = rules.rules.tariff_2026.value;

  const exceedsMax = result.warnings.some((w) => w.code === 'EXCEEDS_MAX_STAY');
  const isExactVoucher =
    result.status === 'paid' &&
    EXACT_VOUCHER_MINUTES.has(result.paidMinutes) &&
    !exceedsMax;

  const isFree15Voucher =
    result.status === 'free' &&
    result.paidMinutes > 0 &&
    result.paidMinutes <= tariff.freeMinutesMax;

  let ticketClass = 'ticket-unknown';
  if (result.status === 'forbidden') {
    ticketClass = 'ticket-forbidden';
  } else if (isFree15Voucher) {
    ticketClass = 'ticket-voucher-15';
  } else if (result.status === 'free') {
    ticketClass = 'ticket-free';
  } else if (isExactVoucher) {
    ticketClass = `ticket-voucher-${result.paidMinutes}`;
  } else if (result.status === 'paid') {
    ticketClass = 'ticket-paid-custom';
  }

  let headline: string = t.unknownTicketTitle;
  let subline = result.explanation[lang];
  let breakdown: string | null = null;
  let combineVerifyNote: string | null = null;

  if (result.status === 'paid') {
    const blocks = Math.ceil(
      Math.min(result.paidMinutes, result.maxStayMin ?? result.paidMinutes) /
        tariff.blockMinutes,
    );
    if (isExactVoucher) {
      const colorWord = t.ticketVoucherNames[result.paidMinutes] ?? '';
      headline = `${t.buyVoucherPrefix} ${colorWord} ${result.paidMinutes}${t.buyVoucherSuffix}`;
      breakdown = `${blocks} × €${tariff.pricePerBlockEur.toFixed(2)}`;
    } else {
      headline =
        lang === 'en'
          ? `Fee for ${result.paidMinutes} paid minutes`
          : `Gebühr für ${result.paidMinutes} kostenpflichtige Minuten`;
      combineVerifyNote = t.checkCombineNote;
    }
  } else if (isFree15Voucher) {
    headline = t.ticketPaidFree15Title;
    breakdown = `€0.00 (${result.paidMinutes} ${t.minutesShort})`;
  } else if (result.status === 'free') {
    headline = t.freeTicketTitle;
    const zoneForNext =
      result.zoneType === 'shopping_street' ? 'shopping_street' : 'normal';
    const nextPaid = findNextPaidWindow(zoneForNext, arrivalDate, rules);
    if (nextPaid) {
      subline = `${t.paidAgainPrefix} ${lang === 'en' ? nextPaid.en : nextPaid.de}`;
    }
  } else if (result.status === 'forbidden') {
    headline = t.forbiddenTicketTitle;
    subline = t.forbiddenTicketBody;
  }

  const feeText = result.feeEur === null ? '—' : `€${result.feeEur.toFixed(2)}`;
  const maxStayText =
    result.maxStayMin === null
      ? result.status === 'free'
        ? t.noMaxLimit
        : '—'
      : result.maxStayMin === 0
        ? '0 min'
        : `${result.maxStayMin / 60} ${t.hoursShort} (${result.maxStayMin} ${t.minutesShort})`;

  const visibleWarnings = result.warnings.filter(
    (w) => w.code !== 'FREE_VOUCHER_REQUIRED' && w.code !== 'UNKNOWN_ZONE',
  );

  return (
    <article
      key={`${result.status}-${result.paidMinutes}-${result.feeEur}`}
      className={`ticket-card ${ticketClass}`}
      aria-live="polite"
    >
      <div className="ticket-top">
        <div className="ticket-heading">
          <p className="ticket-place">
            {locationLabel}
            {zone.district ? ` (${lang === 'en' ? 'District' : 'Bezirk'} ${zone.district})` : ''}
          </p>
          <h2 className="ticket-title">{headline}</h2>
          <p className="ticket-subline">{subline}</p>
        </div>

        <div className="ticket-fee-block">
          <span className="ticket-fee-number">{feeText}</span>
          {breakdown && <span className="ticket-fee-breakdown">{breakdown}</span>}
        </div>
      </div>

      {combineVerifyNote && (
        <div className="ticket-verify-note">
          <span>{combineVerifyNote}</span>
          <span className="verify-chip">{t.verifyBadge}</span>
        </div>
      )}

      <div className="ticket-perforation" aria-hidden="true" />

      <div className="ticket-meta-row">
        <div>
          <span className="ticket-meta-label">{t.zoneLabel}</span>
          <span className="ticket-meta-value">{t.zoneNames[result.zoneType]}</span>
        </div>
        <div>
          <span className="ticket-meta-label">{t.maxStayLabel}</span>
          <span className="ticket-meta-value">{maxStayText}</span>
        </div>
      </div>

      {visibleWarnings.length > 0 && (
        <ul className="ticket-warnings">
          {visibleWarnings.map((w, i) => (
            <li key={`${w.code}-${i}`} className="ticket-warning-row">
              <span>{lang === 'en' ? w.message : w.messageDe}</span>
              {w.verified === false && (
                <span className="verify-chip">{t.verifyBadge}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
