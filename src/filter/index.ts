import type { FeeStatus, RankedResult } from "../types.ts";

export type FeeFilter = "all" | "free" | "paid" | "forbidden";

export function filterByFeeStatus(
  results: RankedResult[],
  filter: FeeFilter,
): RankedResult[] {
  if (filter === "all") {
    return results;
  }
  if (filter === "free") {
    return results.filter(
      (result) => result.fee.status === "free" || result.fee.status === "paid",
    );
  }
  return results.filter((result) => result.fee.status === filter);
}

export function isFreeStatus(status: FeeStatus): boolean {
  return status === "free";
}
