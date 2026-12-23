// Lógica pura del conmutador de política, hallazgo clave y filtro de alertas (T1b).

import type { BacktestSummary, CategoryOverview, SeriesListItem } from "../types/api.ts";

export type Policy = "mean" | "optimal";

export interface CostSplit {
  cost: number;
  stockout: number;
  overstock: number;
}

export function policyView(summary: BacktestSummary, policy: Policy): CostSplit {
  if (policy === "optimal") {
    return {
      cost: summary.order_policy.cost_eur.mean,
      stockout: summary.order_policy.stockout_eur_mean,
      overstock: summary.order_policy.overstock_eur_mean,
    };
  }
  const direct = summary.models.find((m) => m.model === "lightgbm_direct");
  if (!direct) {
    throw new Error("Falta el modelo 'lightgbm_direct' en summary.models.");
  }
  return {
    cost: direct.cost_eur.mean,
    stockout: direct.stockout_eur_mean,
    overstock: direct.overstock_eur_mean,
  };
}

export function savings(summary: BacktestSummary): {
  eur: number;
  pct: number;
  ciLow: number | null;
  ciHigh: number | null;
} {
  const row = summary.bootstrap.find(
    (b) =>
      b.metric === "eur" &&
      b.first === summary.order_policy.model &&
      b.second === "lightgbm_direct",
  );
  return {
    eur: summary.order_policy.saving_vs_direct_eur_mean,
    pct: summary.order_policy.saving_vs_direct_pct,
    ciLow: row ? row.ci_low : null,
    ciHigh: row ? row.ci_high : null,
  };
}

export function interpolateSplit(from: CostSplit, to: CostSplit, t: number): CostSplit {
  const clamped = Math.min(1, Math.max(0, t));
  if (clamped === 0) return { ...from };
  if (clamped === 1) return { ...to };
  const stockout = from.stockout + (to.stockout - from.stockout) * clamped;
  const overstock = from.overstock + (to.overstock - from.overstock) * clamped;
  return {
    cost: stockout + overstock,
    stockout,
    overstock,
  };
}

export function costRatioRange(
  categories: CategoryOverview[],
): { min: number; max: number } | null {
  const ratios: number[] = [];
  for (const cat of categories) {
    if (cat.overstock_rate <= 0) continue;
    const ratio = cat.stockout_margin / cat.overstock_rate;
    if (Number.isFinite(ratio)) {
      ratios.push(ratio);
    }
  }
  if (ratios.length === 0) return null;
  return {
    min: Math.min(...ratios),
    max: Math.max(...ratios),
  };
}

export function filterWarnings(
  items: SeriesListItem[],
  category: string,
  term: string,
): SeriesListItem[] {
  const normalized = term.trim().toUpperCase();
  return items.filter((item) => {
    if (category !== "ALL" && item.cat_id !== category) return false;
    if (normalized && !item.item_id.toUpperCase().includes(normalized)) return false;
    return true;
  });
}
