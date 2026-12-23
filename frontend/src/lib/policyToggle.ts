// Lógica pura del conmutador de política, hallazgo clave y filtro de alertas (T1b).
// Stub mínimo de la Entrega 1 (rojo); la implementación real se hace en la Entrega 2.

import type { BacktestSummary, CategoryOverview, SeriesListItem } from "../types/api.ts";

export type Policy = "mean" | "optimal";

export interface CostSplit {
  cost: number;
  stockout: number;
  overstock: number;
}

export function policyView(_summary: BacktestSummary, _policy: Policy): CostSplit {
  return { cost: 0, stockout: 0, overstock: 0 };
}

export function savings(_summary: BacktestSummary): {
  eur: number;
  pct: number;
  ciLow: number | null;
  ciHigh: number | null;
} {
  return { eur: 0, pct: 0, ciLow: null, ciHigh: null };
}

export function interpolateSplit(_from: CostSplit, _to: CostSplit, _t: number): CostSplit {
  return { cost: -1, stockout: -1, overstock: -1 };
}

export function costRatioRange(
  _categories: CategoryOverview[],
): { min: number; max: number } | null {
  return null;
}

export function filterWarnings(
  _items: SeriesListItem[],
  _category: string,
  _term: string,
): SeriesListItem[] {
  return [];
}
