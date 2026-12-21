import { useEffect, useRef } from "react";
import {
  Map,
  Marker,
  NavigationControl,
  type StyleSpecification,
} from "maplibre-gl";
import type { RankedResult } from "./types.ts";

type MapViewProps = {
  origin: { lat: number; lng: number };
  results: RankedResult[];
  selectedId: string | null;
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
  layers: [{ id: "osm", type: "raster", source: "osm" }],
};

export function MapView({
  origin,
  results,
  selectedId,
  onSelect,
  onTilesFailed,
  onTilesLoaded,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const onTilesFailedRef = useRef(onTilesFailed);
  const onTilesLoadedRef = useRef(onTilesLoaded);
  onTilesFailedRef.current = onTilesFailed;
  onTilesLoadedRef.current = onTilesLoaded;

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
      onTilesLoadedRef.current();
    });
    map.on("error", () => {
      if (!loaded) onTilesFailedRef.current();
    });
    mapRef.current = map;
    return () => {
      window.clearTimeout(failTimer);
      map.remove();
      mapRef.current = null;
    };
  }, [origin.lat, origin.lng]);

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
      el.addEventListener("click", () => onSelect(result.place.id));
      return new Marker({ element: el })
        .setLngLat([result.place.lng, result.place.lat])
        .addTo(map);
    });
  }, [onSelect, results, selectedId]);

  return <div ref={containerRef} className="map-canvas" role="img" />;
}
