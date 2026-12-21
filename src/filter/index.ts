import type { FeeStatus, RankedResult } from "../types.ts";

export type FeeFilter = "all" | "free" | "paid" | "forbidden";

export function filterByFeeStatus(
  results: RankedResult[],
  filter: FeeFilter,
): RankedResult[] {
  if (filter === "all") {
    return results;
  }
  return results.filter((result) => result.fee.status === filter);
}

export function isFreeStatus(status: FeeStatus): boolean {
  return status === "free";
}
