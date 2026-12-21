import { useMemo, useState } from 'react';
import type { FeatureCollection, Point } from 'geojson';
import { loadRules } from '../rules';
import { findNearestGarages, type GarageProperties } from '../zones';
import { UI_COPY, type Lang } from './i18n';

interface GaragesPanelProps {
  lang: Lang;
  lat: number;
  lng: number;
  garagenFc: FeatureCollection<Point, GarageProperties> | null;
  onFocusGarage: (lat: number, lng: number, label: string) => void;
}

function estimateWalkMinutes(distanceKm: number): number {
  // ~4.8 km/h average walking speed
  return Math.max(1, Math.round((distanceKm / 4.8) * 60));
}

export function GaragesPanel({
  lang,
  lat,
  lng,
  garagenFc,
  onFocusGarage,
}: GaragesPanelProps) {
  const t = UI_COPY[lang];
  const [tab, setTab] = useState<'all' | 'pr'>('all');
  const prRule = useMemo(() => loadRules().rules.park_and_ride, []);

  const garages = useMemo(() => {
    if (!garagenFc) return [];
    return findNearestGarages(lat, lng, garagenFc, {
      limit: 5,
      onlyParkAndRide: tab === 'pr',
    });
  }, [garagenFc, lat, lng, tab]);

  const verifiedPrPrice =
    prRule.verified && prRule.value.dailyRateEur !== null
      ? `€${prRule.value.dailyRateEur.toFixed(2)} / day`
      : null;

  return (
    <section className="garages-section" aria-label={t.garagesTitle}>
      <div className="garages-head">
        <h3 className="section-title">{t.garagesTitle}</h3>
        <div className="segmented-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'all'}
            className={tab === 'all' ? 'active' : ''}
            onClick={() => setTab('all')}
          >
            {t.tabAllGarages}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'pr'}
            className={tab === 'pr' ? 'active' : ''}
            onClick={() => setTab('pr')}
          >
            {t.tabParkAndRide}
          </button>
        </div>
      </div>

      <ul className="garage-rows">
        {garages.map((g) => {
          const walkMin = estimateWalkMinutes(g.distanceKm);
          const priceLabel =
            g.isParkAndRide && verifiedPrPrice ? verifiedPrPrice : t.priceNotVerified;
          const labelForPin = [g.name, g.address].filter(Boolean).join(', ');
          const infoUrl = g.parkenAtUrl ?? g.operatorUrl;

          return (
            <li key={g.id} className="garage-row">
              <button
                type="button"
                className="garage-focus-btn"
                onClick={() => onFocusGarage(g.lat, g.lng, labelForPin)}
              >
                <span className="garage-name">{g.name}</span>
                {g.isParkAndRide && <span className="pr-chip">P+R</span>}
              </button>

              <span className="garage-walk">
                {walkMin} {t.walkUnit}
              </span>

              <span className="garage-price">{priceLabel}</span>

              {infoUrl && (
                <a
                  href={infoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="garage-details-link"
                >
                  {t.garageLink}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
