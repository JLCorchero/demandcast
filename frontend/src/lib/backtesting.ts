// Lógica pura de Backtesting W1–W4 (T4: CA1, CA2, CA3, CA4).
// Sin mutar el resumen de entrada. Compatible con Node 22 (--experimental-strip-types).

import type { BacktestSummary } from "../types/api.ts";
import { modelLabel } from "./format.ts";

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

const TAU_TOL = 1e-9;

/**
 * Desglose rotura / sobrestock de «Pedir la media» (level === null) y de la
 * política óptima τ* de cada categoría en una ventana o en la media de las 4.
 * Lanza un Error que nombra la categoría y ventana si falta alguna fila.
 */
export function windowBreakdown(
  summary: BacktestSummary,
  window: WindowKey
): { mean: Split; optimal: Split } {
  const sweep = summary.order_policy_sweep;
  const targetWindows = window === "mean" ? summary.windows : [window];
  const n = targetWindows.length || 1;
  const categories = Object.entries(sweep.assumptions);

  let meanStockout = 0;
  let meanOverstock = 0;
  let optStockout = 0;
  let optOverstock = 0;

  for (const w of targetWindows) {
    for (const [cat, assumption] of categories) {
      const meanRow = sweep.rows.find(
        (r) => r.level === null && r.cat_id === cat && r.backtest_window === w
      );
      if (!meanRow) {
        throw new Error(
          `Falta la fila de la política media para la categoría ${cat} en la ventana ${w}.`
        );
      }
      meanStockout += assumption.stockout_margin * meanRow.shortage_value_eur;
      meanOverstock += assumption.overstock_rate * meanRow.excess_value_eur;

      const optRow = sweep.rows.find(
        (r) =>
          r.level !== null &&
          Math.abs(r.level - assumption.tau) < TAU_TOL &&
          r.cat_id === cat &&
          r.backtest_window === w
      );
      if (!optRow) {
        throw new Error(
          `Falta la fila óptima (τ*=${assumption.tau}) para la categoría ${cat} en la ventana ${w}.`
        );
      }
      optStockout += assumption.stockout_margin * optRow.shortage_value_eur;
      optOverstock += assumption.overstock_rate * optRow.excess_value_eur;
    }
  }

  const meanS = meanStockout / n;
  const meanO = meanOverstock / n;
  const optS = optStockout / n;
  const optO = optOverstock / n;

  return {
    mean: { stockout: meanS, overstock: meanO, cost: meanS + meanO },
    optimal: { stockout: optS, overstock: optO, cost: optS + optO },
  };
}

/**
 * Devuelve los 5 modelos + la política óptima ordenados de menor a mayor coste.
 * `lightgbm_direct` y la política llevan `split` en todas las ventanas; el resto,
 * solo en `mean` (en W1–W4 llevan `null`).
 */
export function costRows(summary: BacktestSummary, window: WindowKey): CostRow[] {
  const breakdown = windowBreakdown(summary, window);
  const rows: CostRow[] = summary.models.map((m) => {
    let split: Split | null = null;
    if (m.model === "lightgbm_direct") {
      split = breakdown.mean;
    } else if (window === "mean") {
      split = {
        stockout: m.stockout_eur_mean,
        overstock: m.overstock_eur_mean,
        cost: m.stockout_eur_mean + m.overstock_eur_mean,
      };
    }
    return {
      model: m.model,
      label: modelLabel(m.model),
      cost: m.cost_eur[window],
      split,
      highlight: false,
    };
  });

  rows.push({
    model: summary.order_policy.model,
    label: modelLabel(summary.order_policy.model),
    cost: summary.order_policy.cost_eur[window],
    split: breakdown.optimal,
    highlight: true,
  });

  return rows.sort((a, b) => a.cost - b.cost || a.model.localeCompare(b.model));
}

function classifyVerdict(
  metric: "eur" | "wape",
  low: number,
  high: number
): ForestRow["verdict"] {
  if (low <= 0 && high >= 0) return "No concluyente";
  if (metric === "eur") {
    return low > 0 ? "Mejora" : "Empeora";
  }
  return high < 0 ? "Mejora" : "Empeora";
}

/**
 * Filas del forest plot para una métrica («eur» o «wape»), en el orden de la respuesta,
 * con etiquetas legibles y veredicto derivado del intervalo respecto al 0.
 */
export function forestRows(summary: BacktestSummary, metric: "eur" | "wape"): ForestRow[] {
  return summary.bootstrap
    .filter((row) => row.metric === metric)
    .map((row) => ({
      key: `${row.first}__${row.second}__${row.metric}`,
      first: modelLabel(row.first),
      second: modelLabel(row.second),
      metric: row.metric,
      point: row.point,
      low: row.ci_low,
      high: row.ci_high,
      verdict: classifyVerdict(row.metric, row.ci_low, row.ci_high),
    }));
}

/**
 * Escala común no simétrica: [min(0, IC mínimo), max(0, IC máximo)] + 5 % de margen
 * por cada lado. Si no hay filas o el ancho es 0 alrededor de 0, devuelve [-1, 1].
 */
export function forestScale(rows: Pick<ForestRow, "low" | "high">[]): {
  domain: [number, number];
  toPct: (value: number) => number;
} {
  let minVal = 0;
  let maxVal = 0;
  for (const r of rows) {
    if (r.low < minVal) minVal = r.low;
    if (r.high > maxVal) maxVal = r.high;
  }
  const span = maxVal - minVal;
  if (rows.length === 0 || span <= 0) {
    const domain: [number, number] = [-1, 1];
    return {
      domain,
      toPct: (value: number) => ((value - domain[0]) / (domain[1] - domain[0])) * 100,
    };
  }
  const pad = span * 0.05;
  const domain: [number, number] = [minVal - pad, maxVal + pad];
  const width = domain[1] - domain[0];
  return {
    domain,
    toPct: (value: number) => ((value - domain[0]) / width) * 100,
  };
}
