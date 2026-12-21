import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { LoadedGeodata } from './geodataLoader';
import type { ThemeMode } from './HeaderBar';
import { UI_COPY, type Lang } from './i18n';
import { reverseGeocodeVienna, type SelectedLocation } from './SearchBar';

interface ParkingMapProps {
  lang: Lang;
  theme: ThemeMode;
  geodata: LoadedGeodata | null;
  selected: SelectedLocation;
  onMapSelect: (loc: SelectedLocation) => void;
}

function applyBasemapPaint(map: maplibregl.Map, theme: ThemeMode) {
  if (!map.getLayer('basemap-tiles')) return;
  if (theme === 'dark') {
    map.setPaintProperty('basemap-tiles', 'raster-saturation', -0.82);
    map.setPaintProperty('basemap-tiles', 'raster-brightness-min', 0);
    map.setPaintProperty('basemap-tiles', 'raster-brightness-max', 0.36);
    map.setPaintProperty('basemap-tiles', 'raster-contrast', 0.15);
  } else {
    map.setPaintProperty('basemap-tiles', 'raster-saturation', -0.75);
    map.setPaintProperty('basemap-tiles', 'raster-brightness-min', 0.06);
    map.setPaintProperty('basemap-tiles', 'raster-brightness-max', 1);
    map.setPaintProperty('basemap-tiles', 'raster-contrast', -0.15);
  }
}

export function ParkingMap({
  lang,
  theme,
  geodata,
  selected,
  onMapSelect,
}: ParkingMapProps) {
  const t = UI_COPY[lang];
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markerRef = useRef<maplibregl.Marker | null>(null);
  const geodataRef = useRef<LoadedGeodata | null>(geodata);
  const onSelectRef = useRef(onMapSelect);
  const langRef = useRef(lang);

  geodataRef.current = geodata;
  onSelectRef.current = onMapSelect;
  langRef.current = lang;

  const [legendOpen, setLegendOpen] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: {
        version: 8,
        sources: {
          basemap: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            maxzoom: 19,
            attribution:
              '© OpenStreetMap contributors | Datenquelle: Stadt Wien – data.wien.gv.at (CC BY)',
          },
        },
        layers: [
          {
            id: 'basemap-tiles',
            type: 'raster',
            source: 'basemap',
          },
        ],
      },
      center: [selected.lng, selected.lat],
      zoom: 14,
      minZoom: 10,
      maxZoom: 18,
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

    map.once('load', () => {
      applyBasemapPaint(map, theme);
    });

    const marker = new maplibregl.Marker({ color: '#1F5FBF' })
      .setLngLat([selected.lng, selected.lat])
      .addTo(map);

    map.on('click', async (ev) => {
      const lat = Number(ev.lngLat.lat.toFixed(5));
      const lng = Number(ev.lngLat.lng.toFixed(5));
      const copy = UI_COPY[langRef.current];
      const gd = geodataRef.current;

      let fallbackLabel: string = copy.selectedPlaceFallback;
      if (gd) {
        const z = gd.zoneIndex.lookup(lat, lng);
        if (z.zoneLabel) {
          fallbackLabel = z.district
            ? `${z.zoneLabel}, ${langRef.current === 'en' ? 'Vienna' : 'Wien'}`
            : z.zoneLabel;
        } else if (z.source === 'outside') {
          fallbackLabel = copy.outsidePlaceFallback;
        }
      }

      onSelectRef.current({ lat, lng, label: fallbackLabel });

      const resolved = await reverseGeocodeVienna(lat, lng);
      if (resolved) {
        onSelectRef.current({ lat, lng, label: resolved });
      }
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      marker.remove();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (map.isStyleLoaded()) {
      applyBasemapPaint(map, theme);
    } else {
      map.once('load', () => applyBasemapPaint(map, theme));
    }
  }, [theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !geodata) return;

    const addOverlays = () => {
      if (map.getSource('wien-zones')) return;

      map.addSource('wien-zones', {
        type: 'geojson',
        data: geodata.zonesFc,
      });
      map.addLayer({
        id: 'wien-zones-fill',
        type: 'fill',
        source: 'wien-zones',
        paint: {
          'fill-color': [
            'case',
            ['==', ['get', 'DAUER'], '1,5 h'],
            '#D97706',
            ['==', ['get', 'ZEITRAUM'], 'Mo.-Fr. (werkt.) v. 9-22 Uhr'],
            '#1F5FBF',
            '#64748B',
          ],
          'fill-opacity': 0.14,
        },
      });
      map.addLayer({
        id: 'wien-zones-outline',
        type: 'line',
        source: 'wien-zones',
        paint: {
          'line-color': '#1F5FBF',
          'line-width': 1,
          'line-opacity': 0.4,
        },
      });

      map.addSource('wien-strips', {
        type: 'geojson',
        data: geodata.stripsFc,
      });
      map.addLayer({
        id: 'wien-strips-line',
        type: 'line',
        source: 'wien-strips',
        paint: {
          'line-color': '#D97706',
          'line-width': 3.5,
          'line-opacity': 0.85,
        },
      });

      map.addSource('wien-anrainer', {
        type: 'geojson',
        data: geodata.anrainerFc,
      });
      map.addLayer({
        id: 'wien-anrainer-line',
        type: 'line',
        source: 'wien-anrainer',
        paint: {
          'line-color': '#C81E1E',
          'line-width': 4,
          'line-opacity': 0.9,
        },
      });

      map.addSource('wien-garages', {
        type: 'geojson',
        data: geodata.garagenFc,
      });
      map.addLayer({
        id: 'wien-garages-circle',
        type: 'circle',
        source: 'wien-garages',
        minzoom: 12,
        paint: {
          'circle-radius': ['case', ['==', ['get', 'PARK_AND_RIDE'], 'Y'], 6.5, 4.5],
          'circle-color': ['case', ['==', ['get', 'PARK_AND_RIDE'], 'Y'], '#1F5FBF', '#334155'],
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 1.5,
        },
      });
    };

    if (map.isStyleLoaded()) {
      addOverlays();
    } else {
      map.once('load', addOverlays);
    }
  }, [geodata]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;

    marker.setLngLat([selected.lng, selected.lat]);
    const isMobile = window.innerWidth < 920;
    map.easeTo({
      center: [selected.lng, selected.lat],
      padding: isMobile ? { top: 100, bottom: 320, left: 16, right: 16 } : { top: 20, bottom: 20, left: 20, right: 20 },
      duration: 350,
    });
  }, [selected.lat, selected.lng]);

  return (
    <div className="map-stage">
      <div ref={containerRef} className="map-canvas" />

      <div className="map-legend-control">
        <button
          type="button"
          className="legend-toggle-btn"
          aria-expanded={legendOpen}
          onClick={() => setLegendOpen((v) => !v)}
        >
          {t.legendToggle}
        </button>

        {legendOpen && (
          <div className="legend-popover" role="region" aria-label={t.legendToggle}>
            <span>
              <i className="swatch swatch-normal" /> {t.legendNormal}
            </span>
            <span>
              <i className="swatch swatch-shopping" /> {t.legendShopping}
            </span>
            <span>
              <i className="swatch swatch-resident" /> {t.legendResident}
            </span>
            <span>
              <i className="swatch swatch-garage" /> {t.legendGarage}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
