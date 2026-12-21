import type { RankedResult } from "../types.ts";

export const MAP_MARKER_LIMIT = 12;

export function markersForMap(
  visible: RankedResult[],
  selectedId: string | null,
  allResults: RankedResult[] = visible,
  limit = MAP_MARKER_LIMIT,
): RankedResult[] {
  const shown = visible.slice(0, Math.max(0, limit));
  if (!selectedId) return shown;
  if (shown.some((item) => item.place.id === selectedId)) return shown;
  const selected =
    visible.find((item) => item.place.id === selectedId) ??
    allResults.find((item) => item.place.id === selectedId);
  return selected ? [...shown, selected] : shown;
}
