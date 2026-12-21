import type { ZoneType } from '../fee';
import { loadRules } from '../rules';
import { UI_COPY, type Lang } from './i18n';
import { buildDayTimeline } from './timelineHelper';

interface DayTimelineProps {
  lang: Lang;
  zoneType: ZoneType;
  arrivalDate: Date;
  durationMin: number;
}

const HOUR_TICKS = [0, 6, 12, 18, 24];

export function DayTimeline({
  lang,
  zoneType,
  arrivalDate,
  durationMin,
}: DayTimelineProps) {
  if (zoneType !== 'normal' && zoneType !== 'shopping_street') {
    return null;
  }

  const t = UI_COPY[lang];
  const rules = loadRules();
  const timeline = buildDayTimeline(zoneType, arrivalDate, durationMin, rules);

  const stayLeftPct = (timeline.stayStartMin / 1440) * 100;
  const stayWidthPct = Math.max(1.5, ((timeline.stayEndMin - timeline.stayStartMin) / 1440) * 100);

  let markerText = '';
  if (timeline.isHoliday || timeline.paidWindows.length === 0) {
    const nextLabel = lang === 'en' ? timeline.nextPaidLabelEn : timeline.nextPaidLabelDe;
    markerText = nextLabel
      ? `${t.timelineAllDayFree} — ${t.timelineNextPaid} ${nextLabel}`
      : t.timelineAllDayFree;
  } else if (timeline.freeFromLabel) {
    markerText = `${t.timelineFreeFrom} ${timeline.freeFromLabel}`;
  } else if (timeline.nextPaidLabelEn) {
    const nextLabel = lang === 'en' ? timeline.nextPaidLabelEn : timeline.nextPaidLabelDe;
    markerText = `${t.timelineNextPaid} ${nextLabel}`;
  }

  return (
    <section className="timeline-section" aria-label={t.timelineTitle}>
      <div className="timeline-header">
        <span className="section-title">{t.timelineTitle}</span>
        {markerText && <span className="timeline-marker-text">{markerText}</span>}
      </div>

      <div className="timeline-bar-track">
        {timeline.paidWindows.map((w, idx) => {
          const left = (w.startMin / 1440) * 100;
          const width = ((w.endMin - w.startMin) / 1440) * 100;
          return (
            <div
              key={idx}
              className={`timeline-paid-fill zone-${zoneType}`}
              style={{ left: `${left}%`, width: `${width}%` }}
              title={t.timelinePaid}
            />
          );
        })}

        <div
          className="timeline-stay-bracket"
          style={{ left: `${stayLeftPct}%`, width: `${stayWidthPct}%` }}
          title={t.timelineStay}
        >
          <span className="stay-cap-left" />
          <span className="stay-cap-right" />
        </div>
      </div>

      <div className="timeline-axis" aria-hidden="true">
        {HOUR_TICKS.map((h) => (
          <span key={h}>{String(h).padStart(2, '0')}</span>
        ))}
      </div>

      <div className="timeline-legend">
        <span className="tl-item">
          <i className={`tl-swatch zone-${zoneType}`} /> {t.timelinePaid}
        </span>
        <span className="tl-item">
          <i className="tl-swatch-stay" /> {t.timelineStay}
        </span>
      </div>
    </section>
  );
}
