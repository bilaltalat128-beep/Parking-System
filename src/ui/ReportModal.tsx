import { useState } from 'react';
import type { ParkingResult } from '../fee';
import { loadRules } from '../rules';
import { UI_COPY, type Lang } from './i18n';

interface ReportModalProps {
  lang: Lang;
  open: boolean;
  onClose: () => void;
  lat: number;
  lng: number;
  locationLabel: string;
  arrivalVienna: string;
  durationMin: number;
  result: ParkingResult;
}

export function ReportModal({
  lang,
  open,
  onClose,
  lat,
  lng,
  locationLabel,
  arrivalVienna,
  durationMin,
  result,
}: ReportModalProps) {
  const t = UI_COPY[lang];
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const rules = loadRules();
  const reportText = [
    `ParkNear Vienna – Rule / Map Report`,
    `Location: ${locationLabel} (${lat}, ${lng})`,
    `Arrival (Europe/Vienna): ${arrivalVienna}`,
    `Duration: ${durationMin} min`,
    `Zone detected: ${result.zoneType}`,
    `Status: ${result.status} | Fee: ${result.feeEur ?? 'N/A'} EUR`,
    `Rules as of: ${rules.metadata.last_verified}`,
    `Rule IDs: ${result.rulesUsed.map((r) => r.id).join(', ') || 'none'}`,
    `Note: [describe what the street sign says]`,
  ].join('\n');

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(reportText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="report-title">
      <div className="modal-card">
        <h3 id="report-title">{t.reportTitle}</h3>
        <p className="modal-desc">{t.reportDesc}</p>
        <textarea className="report-textarea" readOnly value={reportText} rows={9} />
        <div className="modal-actions">
          <button type="button" className="btn btn-primary" onClick={handleCopy}>
            {copied ? t.copied : t.copyReport}
          </button>
          <a
            className="btn btn-secondary"
            href={rules.rules.tariff_2026.source_url}
            target="_blank"
            rel="noopener noreferrer"
          >
            wien.gv.at ↗
          </a>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
}
