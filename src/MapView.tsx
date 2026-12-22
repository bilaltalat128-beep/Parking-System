import { useEffect, useRef } from "react";
import {
  Map,
  Marker,
  NavigationControl,
  type GeoJSONSource,
  type StyleSpecification,
} from "maplibre-gl";
import type { FeeVehicle } from "./fee/index.ts";
import {
  ZONE_FILL_COLOUR_EXPRESSION,
  paintResidentCollection,
  paintStreetCollection,
} from "./map/zoneColour.ts";
import type { RankedResult, RulesData, ThemeMode } from "./types.ts";

type MapViewProps = {
  origin: { lat: number; lng: number };
  results: RankedResult[];
  selectedId: string | null;
  theme: ThemeMode;
  arrival: Date;
  vehicle: FeeVehicle;
  rules: RulesData;
  legend: {
    title: string;
    free: string;
    paid: string;
    forbidden: string;
    unknown: string;
  };
  pin: { lat: number; lng: number } | null;
  onSelect: (id: string) => void;
  onPin: (point: { lat: number; lng: number }) => void;
  onTilesFailed: () => void;
  onTilesLoaded: () => void;
};

const OSM_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      attribution: "© OpenStreetMap contributors",
    },
  },
  layers: [{ id: "basemap-tiles", type: "raster", source: "osm" }],
};

type OverlayCollection = {
  type: string;
  features: {
    type: string;
    properties: Record<string, unknown> | null;
    geometry: unknown;
  }[];
};

function applyBasemapPaint(map: Map, theme: ThemeMode) {
  if (!map.getLayer("basemap-tiles")) return;
  if (theme === "dark") {
    map.setPaintProperty("basemap-tiles", "raster-saturation", -0.82);
    map.setPaintProperty("basemap-tiles", "raster-brightness-min", 0);
    map.setPaintProperty("basemap-tiles", "raster-brightness-max", 0.36);
    map.setPaintProperty("basemap-tiles", "raster-contrast", 0.15);
  } else {
    map.setPaintProperty("basemap-tiles", "raster-saturation", -0.75);
    map.setPaintProperty("basemap-tiles", "raster-brightness-min", 0.06);
    map.setPaintProperty("basemap-tiles", "raster-brightness-max", 1);
    map.setPaintProperty("basemap-tiles", "raster-contrast", -0.15);
  }
}

async function loadCollection(url: string): Promise<OverlayCollection> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to load ${url}`);
  }
  return (await response.json()) as OverlayCollection;
}

export function MapView({
  origin,
  results,
  selectedId,
  theme,
  arrival,
  vehicle,
  rules,
  legend,
  pin,
  onSelect,
  onPin,
  onTilesFailed,
  onTilesLoaded,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const pinMarkerRef = useRef<Marker | null>(null);
  const onSelectRef = useRef(onSelect);
  const onPinRef = useRef(onPin);
  const onTilesFailedRef = useRef(onTilesFailed);
  const onTilesLoadedRef = useRef(onTilesLoaded);
  const themeRef = useRef(theme);
  const paintRef = useRef({ arrival, vehicle, rules });
  const zonesRef = useRef<OverlayCollection | null>(null);
  const kerbsRef = useRef<OverlayCollection | null>(null);
  const residentRef = useRef<OverlayCollection | null>(null);
  onSelectRef.current = onSelect;
  onPinRef.current = onPin;
  onTilesFailedRef.current = onTilesFailed;
  onTilesLoadedRef.current = onTilesLoaded;
  themeRef.current = theme;
  paintRef.current = { arrival, vehicle, rules };

  function applyZonePaint(map: Map) {
    const { arrival: when, vehicle: who, rules: data } = paintRef.current;
    const zones = zonesRef.current;
    const kerbs = kerbsRef.current;
    const resident = residentRef.current;
    const zoneSource = map.getSource("zones") as GeoJSONSource | undefined;
    const kerbSource = map.getSource("kerbs") as GeoJSONSource | undefined;
    const residentSource = map.getSource("resident") as GeoJSONSource | undefined;
    if (zones && zoneSource) {
      zoneSource.setData(paintStreetCollection(zones, when, data, who));
    }
    if (kerbs && kerbSource) {
      kerbSource.setData(paintStreetCollection(kerbs, when, data, who));
    }
    if (resident && residentSource) {
      residentSource.setData(paintResidentCollection(resident));
    }
  }

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new Map({
      container: containerRef.current,
      style: OSM_STYLE,
      center: [origin.lng, origin.lat],
      zoom: 14,
    });
    map.addControl(new NavigationControl({ showCompass: false }));
    let loaded = false;
    let cancelled = false;
    const failTimer = window.setTimeout(() => {
      if (!loaded) onTilesFailedRef.current();
    }, 8000);
    map.on("load", () => {
      loaded = true;
      window.clearTimeout(failTimer);
      applyBasemapPaint(map, themeRef.current);
      onTilesLoadedRef.current();
      const overlays: {
        id: string;
        url: string;
        type: "fill" | "line" | "circle";
        color: string;
        minzoom?: number;
        timed?: boolean;
      }[] = [
        {
          id: "zones",
          url: "/data/wfs/kurzparkzonen.geojson",
          type: "fill",
          color: "#64748B",
          timed: true,
        },
        {
          id: "kerbs",
          url: "/data/wfs/kurzparkstreifen.geojson",
          type: "line",
          color: "#64748B",
          timed: true,
        },
        {
          id: "resident",
          url: "/data/wfs/anrainer.geojson",
          type: "line",
          color: "#C81E1E",
          timed: true,
        },
        {
          id: "disabled",
          url: "/data/wfs/behindertenparkplatz.geojson",
          type: "circle",
          color: "#1F5FBF",
          minzoom: 15,
        },
        {
          id: "garages",
          url: "/data/wfs/garagen.geojson",
          type: "circle",
          color: "#334155",
          minzoom: 15,
        },
      ];

      void (async () => {
        for (const overlay of overlays) {
          if (cancelled) return;
          let data: string | OverlayCollection = overlay.url;
          if (overlay.timed) {
            try {
              const collection = await loadCollection(overlay.url);
              if (overlay.id === "zones") zonesRef.current = collection;
              if (overlay.id === "kerbs") kerbsRef.current = collection;
              if (overlay.id === "resident") residentRef.current = collection;
              data =
                overlay.id === "resident"
                  ? paintResidentCollection(collection)
                  : paintStreetCollection(
                      collection,
                      paintRef.current.arrival,
                      paintRef.current.rules,
                      paintRef.current.vehicle,
                    );
            } catch {
              data = overlay.url;
            }
          }
          if (cancelled) return;
          if (map.getSource(overlay.id)) continue;
          map.addSource(overlay.id, {
            type: "geojson",
            data: data as OverlayCollection,
          });
          if (overlay.type === "fill") {
            map.addLayer({
              id: overlay.id,
              type: "fill",
              source: overlay.id,
              paint: {
                "fill-color": overlay.timed
                  ? ([...ZONE_FILL_COLOUR_EXPRESSION] as never)
                  : overlay.color,
                "fill-opacity": 0.32,
              },
            });
          } else if (overlay.type === "line") {
            map.addLayer({
              id: overlay.id,
              type: "line",
              source: overlay.id,
              paint: {
                "line-color": overlay.timed
                  ? overlay.id === "resident"
                    ? "#C81E1E"
                    : ([...ZONE_FILL_COLOUR_EXPRESSION] as never)
                  : overlay.color,
                "line-width": 3,
              },
            });
          } else {
            map.addLayer({
              id: overlay.id,
              type: "circle",
              source: overlay.id,
              minzoom: overlay.minzoom,
              paint: {
                "circle-color": overlay.color,
                "circle-radius": 4.5,
                "circle-stroke-width": 1.5,
                "circle-stroke-color": "#FFFFFF",
              },
            });
          }
        }
        if (!cancelled) applyZonePaint(map);
      })();
    });
    map.on("click", (event) => {
      const target = event.originalEvent.target;
      if (target instanceof Element && target.closest(".map-marker, .map-pin")) {
        return;
      }
      onPinRef.current({ lat: event.lngLat.lat, lng: event.lngLat.lng });
    });
    map.on("error", () => {
      if (!loaded) onTilesFailedRef.current();
    });
    const resize = () => map.resize();
    const observer = new ResizeObserver(resize);
    observer.observe(containerRef.current);
    mapRef.current = map;
    return () => {
      cancelled = true;
      window.clearTimeout(failTimer);
      observer.disconnect();
      pinMarkerRef.current?.remove();
      pinMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
      zonesRef.current = null;
      kerbsRef.current = null;
      residentRef.current = null;
    };
  }, [origin.lat, origin.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.isStyleLoaded()) {
      applyBasemapPaint(map, theme);
    } else {
      map.once("load", () => applyBasemapPaint(map, theme));
    }
  }, [theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ center: [origin.lng, origin.lat], duration: 400 });
  }, [origin.lat, origin.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.getSource("zones") || map.getSource("kerbs")) {
      applyZonePaint(map);
    }
  }, [arrival, vehicle, rules]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const marker of markersRef.current) marker.remove();
    markersRef.current = results.map((result) => {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `map-marker fit-${result.match.status}${
        selectedId === result.place.id ? " selected" : ""
      }`;
      el.textContent =
        result.match.status === "fits"
          ? "✓"
          : result.match.status === "does_not_fit"
            ? "✕"
            : "?";
      el.setAttribute("aria-label", result.place.name);
      el.addEventListener("click", () => onSelectRef.current(result.place.id));
      return new Marker({ element: el })
        .setLngLat([result.place.lng, result.place.lat])
        .addTo(map);
    });
  }, [results, selectedId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    pinMarkerRef.current?.remove();
    pinMarkerRef.current = null;
    if (!pin) return;
    const el = document.createElement("div");
    el.className = "map-pin";
    el.setAttribute("aria-hidden", "true");
    pinMarkerRef.current = new Marker({ element: el })
      .setLngLat([pin.lng, pin.lat])
      .addTo(map);
  }, [pin, origin.lat, origin.lng]);

  return (
    <div className="map-stage">
      <div ref={containerRef} className="map-canvas" role="img" />
      <ul className="map-legend" aria-label={legend.title}>
        <li>
          <span className="swatch free" aria-hidden="true" />
          {legend.free}
        </li>
        <li>
          <span className="swatch paid" aria-hidden="true" />
          {legend.paid}
        </li>
        <li>
          <span className="swatch forbidden" aria-hidden="true" />
          {legend.forbidden}
        </li>
        <li>
          <span className="swatch unknown" aria-hidden="true" />
          {legend.unknown}
        </li>
      </ul>
    </div>
  );
}
