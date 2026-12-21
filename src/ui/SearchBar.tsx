import { useState, type FormEvent } from 'react';
import { UI_COPY, type Lang } from './i18n';

export interface SelectedLocation {
  lat: number;
  lng: number;
  label: string;
}

export const VIENNA_PRESETS: SelectedLocation[] = [
  { lat: 48.2082, lng: 16.3738, label: 'Stephansplatz, 1010 Wien' },
  { lat: 48.19526, lng: 16.33808, label: 'Mariahilfer Straße 133, 1150 Wien' },
  { lat: 48.2035, lng: 16.359, label: 'Museumsplatz 1, 1070 Wien' },
  { lat: 48.1851, lng: 16.3765, label: 'Am Hauptbahnhof 1, 1100 Wien' },
  { lat: 48.21587, lng: 16.35096, label: 'Mariannengasse 2, 1090 Wien' },
  { lat: 48.12605, lng: 16.56536, label: 'Vienna Airport, Schwechat' },
];

interface NominatimItem {
  lat: string;
  lon: string;
  display_name: string;
  address?: {
    road?: string;
    pedestrian?: string;
    square?: string;
    house_number?: string;
    postcode?: string;
    city?: string;
    town?: string;
    suburb?: string;
  };
}

function formatStreetAddress(item: NominatimItem): string {
  const a = item.address;
  if (a) {
    const street = a.road ?? a.pedestrian ?? a.square;
    const line1 = [street, a.house_number].filter(Boolean).join(' ');
    const locality = [a.postcode, a.city ?? a.town ?? a.suburb].filter(Boolean).join(' ');
    const formatted = [line1, locality].filter(Boolean).join(', ');
    if (formatted) return formatted;
  }
  return item.display_name.split(',').slice(0, 2).join(',').trim();
}

export async function reverseGeocodeVienna(
  lat: number,
  lng: number,
): Promise<string | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${lat}&lon=${lng}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const item = (await res.json()) as NominatimItem;
    return formatStreetAddress(item);
  } catch {
    return null;
  }
}

interface SearchBarProps {
  lang: Lang;
  selectedLabel: string;
  onSelect: (loc: SelectedLocation) => void;
  compact?: boolean;
}

export function SearchBar({ lang, selectedLabel, onSelect, compact = false }: SearchBarProps) {
  const t = UI_COPY[lang];
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<NominatimItem[]>([]);

  async function handleSearch(e: FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setLoading(true);
    setError(null);
    setResults([]);
    try {
      const url =
        `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&countrycodes=at` +
        `&viewbox=16.17,48.33,16.58,48.11&bounded=1&q=${encodeURIComponent(trimmed)}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as NominatimItem[];
      if (data.length === 0) {
        setError(t.searchNoResults);
      } else if (data.length === 1) {
        onSelect({
          lat: Number(data[0].lat),
          lng: Number(data[0].lon),
          label: formatStreetAddress(data[0]),
        });
      } else {
        setResults(data);
      }
    } catch {
      setError(t.searchOffline);
    } finally {
      setLoading(false);
    }
  }

  function handleGeolocate() {
    if (!navigator.geolocation) return;
    setError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(5));
        const lng = Number(pos.coords.longitude.toFixed(5));
        const addr = await reverseGeocodeVienna(lat, lng);
        onSelect({
          lat,
          lng,
          label: addr ?? t.selectedPlaceFallback,
        });
      },
      () => {
        setError(t.locationPermissionError);
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  return (
    <div className={`search-bar-block ${compact ? 'is-compact' : ''}`}>
      <form className="search-row" onSubmit={handleSearch}>
        <input
          type="search"
          className="search-field"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.searchPlaceholder}
          aria-label={t.searchPlaceholder}
        />
        <button type="submit" className="btn-primary-action" disabled={loading}>
          {loading ? t.searching : t.searchBtn}
        </button>
        <button
          type="button"
          className="btn-quiet"
          onClick={handleGeolocate}
          title={t.useMyLocation}
        >
          {t.useMyLocation}
        </button>
      </form>

      <div className="quick-spots-scroll" aria-label="Quick spots">
        {VIENNA_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            className={`spot-chip ${selectedLabel === p.label ? 'active' : ''}`}
            onClick={() => {
              setError(null);
              setResults([]);
              onSelect(p);
            }}
          >
            {p.label.split(',')[0]}
          </button>
        ))}
      </div>

      {error && (
        <p className="inline-feedback" role="status">
          {error}
        </p>
      )}

      {results.length > 0 && (
        <ul className="search-dropdown" role="listbox">
          {results.map((item, idx) => (
            <li key={`${item.lat}-${item.lon}-${idx}`}>
              <button
                type="button"
                className="search-dropdown-item"
                onClick={() => {
                  onSelect({
                    lat: Number(item.lat),
                    lng: Number(item.lon),
                    label: formatStreetAddress(item),
                  });
                  setResults([]);
                }}
              >
                {formatStreetAddress(item)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
