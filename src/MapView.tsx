import { useEffect, useRef } from "react";
import {
  Map,
  Marker,
  NavigationControl,
  type StyleSpecification,
} from "maplibre-gl";
import type { RankedResult, ThemeMode } from "./types.ts";

type MapViewProps = {
  origin: { lat: number; lng: number };
  results: RankedResult[];
  selectedId: string | null;
  theme: ThemeMode;
  onSelect: (id: string) => void;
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

export function MapView({
  origin,
  results,
  selectedId,
  theme,
  onSelect,
  onTilesFailed,
  onTilesLoaded,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const onSelectRef = useRef(onSelect);
  const onTilesFailedRef = useRef(onTilesFailed);
  const onTilesLoadedRef = useRef(onTilesLoaded);
  const themeRef = useRef(theme);
  onSelectRef.current = onSelect;
  onTilesFailedRef.current = onTilesFailed;
  onTilesLoadedRef.current = onTilesLoaded;
  themeRef.current = theme;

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
      }[] = [
        {
          id: "zones",
          url: "/data/wfs/kurzparkzonen.geojson",
          type: "fill",
          color: "#1F5FBF",
        },
        {
          id: "kerbs",
          url: "/data/wfs/kurzparkstreifen.geojson",
          type: "line",
          color: "#D97706",
        },
        {
          id: "resident",
          url: "/data/wfs/anrainer.geojson",
          type: "line",
          color: "#C81E1E",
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
      for (const overlay of overlays) {
        map.addSource(overlay.id, { type: "geojson", data: overlay.url });
        if (overlay.type === "fill") {
          map.addLayer({
            id: overlay.id,
            type: "fill",
            source: overlay.id,
            paint: { "fill-color": overlay.color, "fill-opacity": 0.14 },
          });
        } else if (overlay.type === "line") {
          map.addLayer({
            id: overlay.id,
            type: "line",
            source: overlay.id,
            paint: { "line-color": overlay.color, "line-width": 3 },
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
    });
    map.on("error", () => {
      if (!loaded) onTilesFailedRef.current();
    });
    const resize = () => map.resize();
    const observer = new ResizeObserver(resize);
    observer.observe(containerRef.current);
    mapRef.current = map;
    return () => {
      window.clearTimeout(failTimer);
      observer.disconnect();
      map.remove();
      mapRef.current = null;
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

  return <div ref={containerRef} className="map-canvas" role="img" />;
}
