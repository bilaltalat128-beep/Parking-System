import { useEffect, useRef, useState } from 'react';
import { loadRules } from '../rules';
import { UI_COPY, type Lang } from './i18n';

export type ThemeMode = 'light' | 'dark';

interface HeaderBarProps {
  lang: Lang;
  onLangChange: (lang: Lang) => void;
  theme: ThemeMode;
  onThemeToggle: () => void;
  onOpenReport: () => void;
}

export function HeaderBar({
  lang,
  onLangChange,
  theme,
  onThemeToggle,
  onOpenReport,
}: HeaderBarProps) {
  const t = UI_COPY[lang];
  const rules = loadRules();
  const [popoverOpen, setPopoverOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!popoverOpen) return;
    function onDocClick(e: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setPopoverOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [popoverOpen]);

  const ruleEntries = Object.values(rules.rules);

  return (
    <header className="header-bar">
      <div className="header-brand">
        <span className="brand-mark" aria-hidden="true">
          P
        </span>
        <span className="brand-name">{t.appTitle}</span>
      </div>

      <div className="header-controls">
        <div className="popover-anchor" ref={popoverRef}>
          <button
            type="button"
            className="header-pill-btn"
            aria-expanded={popoverOpen}
            aria-label={`${t.rulesAsOf} ${rules.metadata.last_verified}`}
            onClick={() => setPopoverOpen((v) => !v)}
          >
            <span className="rules-prefix">{t.rulesAsOf} </span>
            {rules.metadata.last_verified}
          </button>

          {popoverOpen && (
            <div className="rules-popover" role="dialog" aria-label={t.rulesPopoverTitle}>
              <div className="popover-head">
                <strong>{t.rulesPopoverTitle}</strong>
                <button
                  type="button"
                  className="popover-close"
                  onClick={() => setPopoverOpen(false)}
                  aria-label={t.close}
                >
                  ×
                </button>
              </div>
              <p className="popover-disclaimer">{t.streetSignDisclaimer}</p>
              <ul className="popover-sources">
                {ruleEntries.map((r) => (
                  <li key={r.id}>
                    <a href={r.source_url} target="_blank" rel="noopener noreferrer">
                      {r.id.replace(/_/g, ' ')}
                    </a>
                    <span className="popover-meta">
                      Valid from {r.valid_from}, verified {r.last_verified}
                      {!r.verified ? ` (${t.verifyBadge})` : ''}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="popover-footer">
                <span className="popover-attr">{t.attributionText}</span>
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => {
                    setPopoverOpen(false);
                    onOpenReport();
                  }}
                >
                  {t.reportBtn}
                </button>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          className="header-icon-btn"
          onClick={onThemeToggle}
          aria-label={t.switchTheme}
          title={theme === 'light' ? t.themeDark : t.themeLight}
        >
          {theme === 'light' ? '☾' : '☀'}
        </button>

        <div className="lang-switch" role="group" aria-label="Language">
          <button
            type="button"
            className={lang === 'en' ? 'active' : ''}
            onClick={() => onLangChange('en')}
          >
            En
          </button>
          <button
            type="button"
            className={lang === 'de' ? 'active' : ''}
            onClick={() => onLangChange('de')}
          >
            De
          </button>
        </div>
      </div>
    </header>
  );
}
