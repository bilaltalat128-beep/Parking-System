import type { ParkingResult } from '../fee';
import { loadRules } from '../rules';
import { UI_COPY, type Lang } from './i18n';

interface HowToPayStepperProps {
  lang: Lang;
  result: ParkingResult;
}

export function HowToPayStepper({ lang, result }: HowToPayStepperProps) {
  if (result.howToPay.length === 0) {
    return null;
  }

  const t = UI_COPY[lang];
  const payRule = loadRules().rules.payment_no_meters.value;
  const parkster = payRule.digitalApps.find((a) => a.id === 'parkster');

  return (
    <section className="stepper-section" aria-label={t.howToPayTitle}>
      <h3 className="section-title">{t.howToPayTitle}</h3>
      <ol className="pay-stepper">
        <li className="pay-step">
          <span className="step-num" aria-hidden="true">
            1
          </span>
          <div className="step-body">
            <strong>{t.payStep1}</strong>
          </div>
        </li>
        <li className="pay-step">
          <span className="step-num" aria-hidden="true">
            2
          </span>
          <div className="step-body">
            <span>{t.payStep2}</span>
          </div>
        </li>
        <li className="pay-step">
          <span className="step-num" aria-hidden="true">
            3
          </span>
          <div className="step-body">
            <span>{t.payStep3}</span>
            {parkster && !parkster.verified && (
              <span className="verify-chip" title={lang === 'en' ? parkster.summaryEn : parkster.summaryDe}>
                Parkster: {t.verifyBadge}
              </span>
            )}
          </div>
        </li>
      </ol>
    </section>
  );
}
