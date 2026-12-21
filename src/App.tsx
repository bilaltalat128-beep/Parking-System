import { useEffect, useMemo, useState } from 'react';
import {
  calculate,
  getViennaParts,
  parseViennaWallTime,
  type ParkingResult,
  type ZoneClassification,
} from './fee';
import { loadRules, type RulesFile } from './rules';
import { BottomSheet } from './ui/BottomSheet';
import { ControlsBar } from './ui/ControlsBar';
import { GaragesPanel } from './ui/GaragesPanel';
import { loadGeodata, type LoadedGeodata } from './ui/geodataLoader';
import { HeaderBar, type ThemeMode } from './ui/HeaderBar';
import { HowToPayStepper } from './ui/HowToPayStepper';
import { UI_COPY, type Lang } from './ui/i18n';
import { ParkingMap } from './ui/ParkingMap';
import { ReportModal } from './ui/ReportModal';
import { ResultCard } from './ui/ResultCard';
import { SearchBar, VIENNA_PRESETS, type SelectedLocation } from './ui/SearchBar';
import { DayTimeline } from './ui/DayTimeline';
import { buildDayTimeline } from './ui/timelineHelper';

function getNowViennaInput(): string {
  const p = getViennaParts(new Date());
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.dateKey}T${pad(p.hour)}:${pad(p.minute)}`;
}

function getInitialTheme(): ThemeMode {
  if (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

function buildStatusSummary(
  lang: Lang,
  result: ParkingResult,
  arrivalDate: Date,
  durationMin: number,
  rules: RulesFile,
): string {
  const t = UI_COPY[lang];
  if (result.status === 'forbidden') return t.statusSummaryForbidden;
  if (result.status === 'unknown') return t.statusSummaryUnknown;

  if (result.status === 'paid') {
    const zoneForTl = result.zoneType === 'shopping_street' ? 'shopping_street' : 'normal';
    const tl = buildDayTimeline(zoneForTl, arrivalDate, durationMin, rules);
    if (result.paidFrom && tl.freeFromLabel) {
      const arrivalHHMM = getViennaParts(arrivalDate);
      const pad = (n: number) => String(n).padStart(2, '0');
      const nowStr = `${pad(arrivalHHMM.hour)}:${pad(arrivalHHMM.minute)}`;
      const paidStartStr = result.paidFrom.slice(11, 16);
      if (paidStartStr > nowStr) {
        return `${t.statusSummaryPaidLater} ${paidStartStr}`;
      }
      return `${t.statusSummaryPaid} ${tl.freeFromLabel}`;
    }
    return `${t.statusSummaryPaid} ${result.paidUntil?.slice(11, 16) ?? ''}`.trim();
  }

  return t.statusSummaryFree;
}

export function App() {
  const rules = useMemo(() => loadRules(), []);
  const [lang, setLang] = useState<Lang>('en');
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const t = UI_COPY[lang];

  const [geodata, setGeodata] = useState<LoadedGeodata | null>(null);
  const [geoError, setGeoError] = useState(false);

  const [selected, setSelected] = useState<SelectedLocation>(VIENNA_PRESETS[0]);
  const [arrivalInput, setArrivalInput] = useState<string>(() => getNowViennaInput());
  const [durationMin, setDurationMin] = useState<number>(60);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    loadGeodata()
      .then((data) => setGeodata(data))
      .catch(() => setGeoError(true));
  }, []);

  const zone: ZoneClassification = useMemo(() => {
    if (!geodata) {
      return { zoneType: 'unknown', source: 'outside' };
    }
    return geodata.zoneIndex.lookup(selected.lat, selected.lng);
  }, [geodata, selected.lat, selected.lng]);

  const arrivalDate = useMemo(() => {
    try {
      return parseViennaWallTime(arrivalInput);
    } catch {
      return new Date();
    }
  }, [arrivalInput]);

  const result = useMemo(
    () => calculate(zone, arrivalDate, durationMin, rules),
    [zone, arrivalDate, durationMin, rules],
  );

  const statusSummary = useMemo(
    () => buildStatusSummary(lang, result, arrivalDate, durationMin, rules),
    [lang, result, arrivalDate, durationMin, rules],
  );

  const renderPanelBody = (idPrefix: string) => (
    <div className="panel-stack">
      <ControlsBar
        idPrefix={idPrefix}
        lang={lang}
        arrivalInput={arrivalInput}
        onArrivalChange={setArrivalInput}
        onResetNow={() => setArrivalInput(getNowViennaInput())}
        durationMin={durationMin}
        onDurationChange={setDurationMin}
      />

      {!geodata && !geoError && <p className="inline-feedback">{t.loadingGeodata}</p>}
      {geoError && (
        <p className="inline-feedback is-error" role="alert">
          {t.geodataError}
        </p>
      )}

      {geodata && (
        <>
          <ResultCard
            lang={lang}
            result={result}
            zone={zone}
            arrivalDate={arrivalDate}
            locationLabel={selected.label}
          />

          <DayTimeline
            lang={lang}
            zoneType={result.zoneType}
            arrivalDate={arrivalDate}
            durationMin={durationMin}
          />

          <HowToPayStepper lang={lang} result={result} />
        </>
      )}

      <GaragesPanel
        lang={lang}
        lat={selected.lat}
        lng={selected.lng}
        garagenFc={geodata?.garagenFc ?? null}
        onFocusGarage={(lat, lng, label) => setSelected({ lat, lng, label })}
      />
    </div>
  );

  return (
    <div className="app-viewport">
      <HeaderBar
        lang={lang}
        onLangChange={setLang}
        theme={theme}
        onThemeToggle={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        onOpenReport={() => setReportOpen(true)}
      />

      <div className="workspace-layout">
        <aside className="desktop-sidebar">
          <SearchBar lang={lang} selectedLabel={selected.label} onSelect={setSelected} />
          <div className="desktop-status-line">
            <span className={`sheet-status-dot tone-${result.status}`} aria-hidden="true" />
            <span>{statusSummary}</span>
          </div>
          {renderPanelBody('desktop')}
        </aside>

        <main className="map-pane">
          <div className="mobile-floating-search">
            <SearchBar
              lang={lang}
              selectedLabel={selected.label}
              onSelect={setSelected}
              compact
            />
          </div>

          <ParkingMap
            lang={lang}
            theme={theme}
            geodata={geodata}
            selected={selected}
            onMapSelect={setSelected}
          />

          <BottomSheet lang={lang} summaryLine={statusSummary} statusTone={result.status}>
            {renderPanelBody('mobile')}
          </BottomSheet>
        </main>
      </div>

      <ReportModal
        lang={lang}
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        lat={selected.lat}
        lng={selected.lng}
        locationLabel={selected.label}
        arrivalVienna={arrivalInput}
        durationMin={durationMin}
        result={result}
      />
    </div>
  );
}
