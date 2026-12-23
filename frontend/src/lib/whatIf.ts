// Lógica pura del simulador What-If (T3).
// Reutiliza `policyCosts`, `cheapestPolicy` y `nearestLevel` de `policyCost.ts` sin modificarlo.

import type { OrderPolicySweep } from "../types/api.ts";
import { cheapestPolicy, nearestLevel, policyCosts } from "./policyCost.ts";
import type { PolicyCost } from "./policyCost.ts";

export const MARGIN_LIMITS = { min: 5, max: 70, step: 1 };
export const OVERSTOCK_LIMITS = { min: 1, max: 30, step: 1 };

const CURVE_MIN_RATIO = 1;
const CURVE_MAX_RATIO = 20;

export interface Assumptions {
  marginPct: number;
  overstockPct: number;
}

export interface WhatIfResult {
  tau: number;
  ratio: number;
  costs: PolicyCost[];
  mean: PolicyCost | null;
  best: PolicyCost | null;
  saving: number;
  savingPct: number;
  nearest: number | null;
  belowTrained: boolean;
  maxCost: number;
}

/** Supuestos base por categoría en enteros (%), en el orden de la respuesta. */
export function defaultAssumptions(sweep: OrderPolicySweep): Record<string, Assumptions> {
  const result: Record<string, Assumptions> = {};
  for (const [cat, a] of Object.entries(sweep.assumptions)) {
    result[cat] = {
      marginPct: Math.round(a.stockout_margin * 100),
      overstockPct: Math.round(a.overstock_rate * 100),
    };
  }
  return result;
}

/** Calcula τ*, ratio y costes por política para una categoría y unos supuestos dados. */
export function whatIf(
  sweep: OrderPolicySweep,
  category: string,
  a: Assumptions
): WhatIfResult {
  const denom = a.marginPct + a.overstockPct;
  const tau = denom > 0 ? a.marginPct / denom : 0;
  const ratio = a.overstockPct > 0 ? a.marginPct / a.overstockPct : 0;
  const costs = policyCosts(sweep, category, a.marginPct / 100, a.overstockPct / 100);
  const mean = costs.find((c) => c.level === null) ?? null;
  const best = cheapestPolicy(costs);
  const saving = mean && best ? mean.cost - best.cost : 0;
  const savingPct = mean && mean.cost > 0 ? (saving / mean.cost) * 100 : 0;
  const nearest = nearestLevel(tau, sweep.levels);
  const belowTrained = sweep.levels.length > 0 && tau < Math.min(...sweep.levels);
  const maxCost = Math.max(...costs.map((c) => c.cost), 0);

  return {
    tau,
    ratio,
    costs,
    mean,
    best,
    saving,
    savingPct,
    nearest,
    belowTrained,
    maxCost,
  };
}

/** Punto sobre la curva τ* = r / (r + 1), acotando el ratio a [1, 20]. */
export function curvePoint(ratio: number): { ratio: number; tauPct: number; outside: boolean } {
  const clamped = Math.min(CURVE_MAX_RATIO, Math.max(CURVE_MIN_RATIO, ratio));
  const outside = ratio < CURVE_MIN_RATIO || ratio > CURVE_MAX_RATIO;
  const tauPct = Number(((clamped / (clamped + 1)) * 100).toFixed(1));
  return { ratio: clamped, tauPct, outside };
}
