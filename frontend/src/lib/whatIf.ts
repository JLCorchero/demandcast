// Lógica pura del simulador What-If (T3).
// Stubs mínimos para Entrega 1 (rojo): fallan por aserción, nunca por excepción.

import type { OrderPolicySweep } from "../types/api.ts";
import type { PolicyCost } from "./policyCost.ts";

export const MARGIN_LIMITS = { min: 5, max: 70, step: 1 };
export const OVERSTOCK_LIMITS = { min: 1, max: 30, step: 1 };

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
export function defaultAssumptions(_sweep: OrderPolicySweep): Record<string, Assumptions> {
  return {};
}

/** Calcula τ*, ratio y costes por política para una categoría y unos supuestos dados. */
export function whatIf(
  _sweep: OrderPolicySweep,
  _category: string,
  _a: Assumptions
): WhatIfResult {
  return {
    tau: 0,
    ratio: 0,
    costs: [],
    mean: null,
    best: null,
    saving: 0,
    savingPct: 0,
    nearest: null,
    belowTrained: false,
    maxCost: 0,
  };
}

/** Punto sobre la curva τ* = r / (r + 1), acotando el ratio a [1, 20]. */
export function curvePoint(_ratio: number): { ratio: number; tauPct: number; outside: boolean } {
  return { ratio: 0, tauPct: 0, outside: false };
}
