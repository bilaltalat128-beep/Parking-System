import { UI_COPY, type Lang } from './i18n';

export const VOUCHER_OPTIONS = [
  { minutes: 15, voucherKey: '15' },
  { minutes: 30, voucherKey: '30' },
  { minutes: 60, voucherKey: '60' },
  { minutes: 90, voucherKey: '90' },
  { minutes: 120, voucherKey: '120' },
] as const;

interface ControlsBarProps {
  idPrefix: string;
  lang: Lang;
  arrivalInput: string;
  onArrivalChange: (val: string) => void;
  onResetNow: () => void;
  durationMin: number;
  onDurationChange: (min: number) => void;
}

export function ControlsBar({
  idPrefix,
  lang,
  arrivalInput,
  onArrivalChange,
  onResetNow,
  durationMin,
  onDurationChange,
}: ControlsBarProps) {
  const t = UI_COPY[lang];
  const isExactVoucher = VOUCHER_OPTIONS.some((v) => v.minutes === durationMin);
  const arrivalId = `${idPrefix}-arrival-input`;

  return (
    <div className="controls-block">
      <div className="arrival-field">
        <label htmlFor={arrivalId} className="field-label">
          {t.arrivalLabel}
        </label>
        <div className="arrival-input-row">
          <input
            id={arrivalId}
            type="datetime-local"
            className="datetime-input"
            value={arrivalInput}
            onChange={(e) => {
              if (e.target.value) onArrivalChange(e.target.value);
            }}
          />
          <button type="button" className="btn-quiet" onClick={onResetNow}>
            {t.nowBtn}
          </button>
        </div>
      </div>

      <div className="duration-field">
        <div className="duration-label-row">
          <span className="field-label">{t.durationLabel}</span>
          <span className="duration-readout">
            {durationMin} {t.minutesShort}
          </span>
        </div>

        <div className="voucher-selector" role="group" aria-label={t.durationLabel}>
          {VOUCHER_OPTIONS.map((opt) => {
            const active = durationMin === opt.minutes;
            return (
              <button
                key={opt.minutes}
                type="button"
                aria-pressed={active}
                className={`voucher-btn voucher-${opt.voucherKey} ${active ? 'active' : ''}`}
                onClick={() => onDurationChange(opt.minutes)}
              >
                <span className="voucher-dot" aria-hidden="true" />
                <span className="voucher-mins">
                  {opt.minutes} {t.minutesShort}
                </span>
              </button>
            );
          })}

          <div className={`custom-stepper ${!isExactVoucher ? 'active' : ''}`}>
            <span className="custom-stepper-label">{t.customLabel}</span>
            <div className="custom-stepper-btns">
              <button
                type="button"
                className="stepper-btn"
                aria-label={t.decreaseDuration}
                onClick={() => onDurationChange(Math.max(15, durationMin - 15))}
                disabled={durationMin <= 15}
              >
                −
              </button>
              <button
                type="button"
                className="stepper-btn"
                aria-label={t.increaseDuration}
                onClick={() => onDurationChange(Math.min(360, durationMin + 15))}
                disabled={durationMin >= 360}
              >
                +
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
