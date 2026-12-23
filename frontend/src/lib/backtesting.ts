// Stubs mínimos de la lógica pura de Backtesting W1–W4 (T4, Entrega 1 en rojo).
// No lanzan excepciones ni rompen imports: los tests deben fallar por aserción.

import type { BacktestSummary } from "../types/api.ts";

export type WindowKey = "mean" | "W1" | "W2" | "W3" | "W4";

export interface Split {
  stockout: number;
  overstock: number;
  cost: number;
}

export interface CostRow {
  model: string;
  label: string;
  cost: number;
  split: Split | null;
  highlight: boolean;
}

export interface ForestRow {
  key: string;
  first: string;
  second: string;
  metric: "eur" | "wape";
  point: number;
  low: number;
  high: number;
  verdict: "Mejora" | "Empeora" | "No concluyente";
}

export function windowBreakdown(
  _summary: BacktestSummary,
  _window: WindowKey
): { mean: Split; optimal: Split } {
  return {
    mean: { stockout: 0, overstock: 0, cost: 0 },
    optimal: { stockout: 0, overstock: 0, cost: 0 },
  };
}

export function costRows(_summary: BacktestSummary, _window: WindowKey): CostRow[] {
  return [];
}

export function forestRows(_summary: BacktestSummary, _metric: "eur" | "wape"): ForestRow[] {
  return [];
}

export function forestScale(_rows: Pick<ForestRow, "low" | "high">[]): {
  domain: [number, number];
  toPct: (value: number) => number;
} {
  return {
    domain: [1, 2],
    toPct: () => -1,
  };
}
