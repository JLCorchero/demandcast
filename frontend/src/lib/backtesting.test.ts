// Tests de lógica pura de Backtesting W1–W4 (T4: CA1, CA2, CA3, CA4).
// Compatible con Node 22 (`node --test --experimental-strip-types`): sin `enum` e imports con `.ts`.
// Cifras esperadas tomadas literalmente de la tabla de `docs/tareas/9.4.md`.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import type { BacktestSummary } from "../types/api.ts";
import {
  costRows,
  forestRows,
  forestScale,
  windowBreakdown,
} from "./backtesting.ts";
import type { WindowKey } from "./backtesting.ts";

const AQUI = dirname(fileURLToPath(import.meta.url));
const RESUMEN_PATH = join(AQUI, "../../../docs/resultados/resumen_backtesting.json");

function loadSummary(): BacktestSummary {
  return JSON.parse(readFileSync(RESUMEN_PATH, "utf8")) as BacktestSummary;
}

const SUMMARY = loadSummary();
const SUMMARY_SNAPSHOT = JSON.stringify(SUMMARY);
const TOL_EUR = 0.01;
const TOL_WAPE = 1e-6;

function assertClose(actual: number, expected: number, tol: number, label: string): void {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
    `${label}: esperado ${expected} (±${tol}), recibido ${actual}`
  );
}

/** Generador pseudoaleatorio determinista (LCG) con semilla fija. */
function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

// CA1: tabla exacta de windowBreakdown (cifras del ticket, ±0,01 €).
const BREAKDOWN_CASES: Array<{
  window: WindowKey;
  mean: { stockout: number; overstock: number; cost: number };
  optimal: { stockout: number; overstock: number; cost: number };
}> = [
  {
    window: "W1",
    mean: { stockout: 54374.09, overstock: 9151.88, cost: 63525.96 },
    optimal: { stockout: 20218.53, overstock: 23173.43, cost: 43391.96 },
  },
  {
    window: "W2",
    mean: { stockout: 53636.67, overstock: 9642.67, cost: 63279.34 },
    optimal: { stockout: 20232.05, overstock: 23954.44, cost: 44186.49 },
  },
  {
    window: "W3",
    mean: { stockout: 52801.44, overstock: 10498.09, cost: 63299.53 },
    optimal: { stockout: 20395.96, overstock: 23871.43, cost: 44267.39 },
  },
  {
    window: "W4",
    mean: { stockout: 58591.2, overstock: 9900.71, cost: 68491.9 },
    optimal: { stockout: 23104.69, overstock: 24238.94, cost: 47343.63 },
  },
  {
    window: "mean",
    mean: { stockout: 54850.85, overstock: 9798.34, cost: 64649.18 },
    optimal: { stockout: 20987.81, overstock: 23809.56, cost: 44797.37 },
  },
];

for (const c of BREAKDOWN_CASES) {
  test(`CA1: windowBreakdown(${c.window}) reproduce la tabla del ticket y cuadra con cost_eur`, () => {
    const res = windowBreakdown(SUMMARY, c.window);
    assertClose(res.mean.stockout, c.mean.stockout, TOL_EUR, `${c.window} media rotura`);
    assertClose(res.mean.overstock, c.mean.overstock, TOL_EUR, `${c.window} media sobrestock`);
    assertClose(res.mean.cost, c.mean.cost, TOL_EUR, `${c.window} media coste`);
    assertClose(res.optimal.stockout, c.optimal.stockout, TOL_EUR, `${c.window} óptima rotura`);
    assertClose(res.optimal.overstock, c.optimal.overstock, TOL_EUR, `${c.window} óptima sobrestock`);
    assertClose(res.optimal.cost, c.optimal.cost, TOL_EUR, `${c.window} óptima coste`);

    const direct = SUMMARY.models.find((m) => m.model === "lightgbm_direct");
    assert.ok(direct !== undefined, "lightgbm_direct debe existir en el resumen");
    assertClose(
      res.mean.cost,
      direct.cost_eur[c.window],
      TOL_EUR,
      `${c.window} cuadre media vs cost_eur`
    );
    assertClose(
      res.optimal.cost,
      SUMMARY.order_policy.cost_eur[c.window],
      TOL_EUR,
      `${c.window} cuadre óptima vs cost_eur`
    );
    assert.equal(JSON.stringify(SUMMARY), SUMMARY_SNAPSHOT, "no debe mutar el resumen");
  });
}

// CA1: falta una fila necesaria en order_policy_sweep → error que nombra qué falta.
test("CA1: windowBreakdown lanza un error que nombra la fila ausente (media)", () => {
  const broken = loadSummary();
  broken.order_policy_sweep.rows = broken.order_policy_sweep.rows.filter(
    (r) => !(r.level === null && r.cat_id === "FOODS" && r.backtest_window === "W1")
  );
  assert.throws(
    () => windowBreakdown(broken, "W1"),
    (err: unknown) => {
      assert.ok(err instanceof Error, "debe lanzar Error");
      assert.match(err.message, /FOODS/, "el error debe nombrar la categoría FOODS");
      assert.match(err.message, /W1/, "el error debe nombrar la ventana W1");
      return true;
    }
  );
});

test("CA1: windowBreakdown lanza un error que nombra la fila ausente (óptima)", () => {
  const broken = loadSummary();
  const tauHousehold = broken.order_policy_sweep.assumptions.HOUSEHOLD.tau;
  broken.order_policy_sweep.rows = broken.order_policy_sweep.rows.filter(
    (r) =>
      !(
        r.level !== null &&
        Math.abs(r.level - tauHousehold) < 1e-9 &&
        r.cat_id === "HOUSEHOLD" &&
        r.backtest_window === "W3"
      )
  );
  assert.throws(
    () => windowBreakdown(broken, "W3"),
    (err: unknown) => {
      assert.ok(err instanceof Error, "debe lanzar Error");
      assert.match(err.message, /HOUSEHOLD/, "el error debe nombrar la categoría HOUSEHOLD");
      assert.match(err.message, /W3/, "el error debe nombrar la ventana W3");
      return true;
    }
  );
});

// CA2: costRows en mean (6 filas ordenadas por coste asc., todas con split, solo la política con highlight).
test("CA2: costRows(mean) ordena las 6 filas por coste con split en todas y highlight solo en la política", () => {
  const rows = costRows(SUMMARY, "mean");
  assert.deepStrictEqual(
    rows.map((r) => r.model),
    [
      "lightgbm_quantile pedido + CQR",
      "lightgbm_direct",
      "lightgbm_lag28",
      "moving_average_28",
      "naive",
      "seasonal_naive_7",
    ]
  );
  assert.deepStrictEqual(
    rows.map((r) => r.highlight),
    [true, false, false, false, false, false]
  );
  assert.equal(rows[0].label, "Pedido τ*", "la etiqueta de la política debe ser Pedido τ*");
  for (const r of rows) {
    assert.ok(r.split !== null, `${r.model} en mean debe tener split`);
    assertClose(r.split.stockout + r.split.overstock, r.cost, TOL_EUR, `${r.model} suma split`);
    assert.ok(!/τ_c|CQR/.test(r.label), `${r.label}: no debe contener τ_c ni CQR`);
  }
  assertClose(rows[0].cost, 44797.37, TOL_EUR, "política óptima en mean");
  assertClose(rows[1].cost, 64649.18, TOL_EUR, "lightgbm_direct en mean");
  assertClose(rows[5].cost, 77741.69, TOL_EUR, "seasonal_naive_7 en mean");
  assert.equal(JSON.stringify(SUMMARY), SUMMARY_SNAPSHOT, "no debe mutar el resumen");
});

// CA2: costRows en W2 (solo la política y lightgbm_direct llevan split; el resto null).
test("CA2: costRows(W2) ordena las 6 filas y deja split null salvo en política y lightgbm_direct", () => {
  const rows = costRows(SUMMARY, "W2");
  assert.deepStrictEqual(
    rows.map((r) => r.model),
    [
      "lightgbm_quantile pedido + CQR",
      "lightgbm_direct",
      "lightgbm_lag28",
      "moving_average_28",
      "naive",
      "seasonal_naive_7",
    ]
  );
  assert.deepStrictEqual(
    rows.map((r) => r.split !== null),
    [true, true, false, false, false, false]
  );
  assert.deepStrictEqual(
    rows.map((r) => r.highlight),
    [true, false, false, false, false, false]
  );
  assertClose(rows[0].cost, 44186.49, TOL_EUR, "política óptima en W2");
  assertClose(rows[1].cost, 63279.34, TOL_EUR, "lightgbm_direct en W2");
  assertClose(rows[2].cost, 64456.2, TOL_EUR, "lightgbm_lag28 en W2");
  assertClose(rows[3].cost, 64736.15, TOL_EUR, "moving_average_28 en W2");
  assertClose(rows[4].cost, 70708.02, TOL_EUR, "naive en W2");
  assertClose(rows[5].cost, 74913.46, TOL_EUR, "seasonal_naive_7 en W2");
  assert.equal(JSON.stringify(SUMMARY), SUMMARY_SNAPSHOT, "no debe mutar el resumen");
});

// CA3 / CA4: forestRows con las 5 filas reales (3 en € y 2 en WAPE).
test("CA3/CA4: forestRows(eur) devuelve las 3 filas reales en orden con etiquetas legibles", () => {
  const rows = forestRows(SUMMARY, "eur");
  assert.equal(rows.length, 3);
  assert.deepStrictEqual(
    rows.map((r) => r.metric),
    ["eur", "eur", "eur"]
  );
  assert.deepStrictEqual(
    rows.map((r) => r.verdict),
    ["Mejora", "Mejora", "Mejora"]
  );
  assertClose(rows[0].point, 2175.88, TOL_EUR, "eur fila 0 punto");
  assertClose(rows[0].low, 1649.71, TOL_EUR, "eur fila 0 low");
  assertClose(rows[0].high, 2782.79, TOL_EUR, "eur fila 0 high");
  assertClose(rows[1].point, 853.29, TOL_EUR, "eur fila 1 punto");
  assertClose(rows[2].point, 19851.82, TOL_EUR, "eur fila 2 punto");
  assert.equal(rows[2].first, "Pedido τ*", "la etiqueta legible debe ser Pedido τ*");
  for (const r of rows) {
    assert.ok(r.key.length > 0, "key no debe estar vacía");
    assert.ok(!/lightgbm_|moving_average_|τ_c|CQR/.test(r.first), `first sin clave técnica: ${r.first}`);
    assert.ok(!/lightgbm_|moving_average_|τ_c|CQR/.test(r.second), `second sin clave técnica: ${r.second}`);
  }
  assert.equal(new Set(rows.map((r) => r.key)).size, 3, "las keys deben ser únicas");
  assert.equal(JSON.stringify(SUMMARY), SUMMARY_SNAPSHOT, "no debe mutar el resumen");
});

test("CA3/CA4: forestRows(wape) devuelve las 2 filas reales con lag 28 'No concluyente'", () => {
  const rows = forestRows(SUMMARY, "wape");
  assert.equal(rows.length, 2);
  assert.deepStrictEqual(
    rows.map((r) => r.metric),
    ["wape", "wape"]
  );
  assert.deepStrictEqual(
    rows.map((r) => r.verdict),
    ["Mejora", "No concluyente"]
  );
  assertClose(rows[0].point, -0.022875, TOL_WAPE, "wape directo punto");
  assertClose(rows[1].point, -0.005414, TOL_WAPE, "wape lag28 punto");
  assert.ok(rows[1].high > 0, "lag28 wape ci_high debe cruzar el 0 (> 0)");
  assertClose(rows[1].high, 0.000201, TOL_WAPE, "wape lag28 ci_high");
  assert.equal(new Set(rows.map((r) => r.key)).size, 2, "las keys deben ser únicas");
  assert.equal(JSON.stringify(SUMMARY), SUMMARY_SNAPSHOT, "no debe mutar el resumen");
});

// CA4: frontera cuando el IC toca exactamente el 0 y casos de «Empeora» en ambas métricas.
test("CA4: forestRows clasifica como 'No concluyente' cualquier intervalo que toque el 0", () => {
  const synthetic = loadSummary();
  synthetic.bootstrap = [
    {
      first: "lightgbm_direct",
      second: "moving_average_28",
      metric: "eur",
      point: 100,
      ci_low: 0,
      ci_high: 200,
      verdict: "mejora real",
    },
    {
      first: "lightgbm_lag28",
      second: "moving_average_28",
      metric: "eur",
      point: -100,
      ci_low: -200,
      ci_high: 0,
      verdict: "empeora",
    },
    {
      first: "lightgbm_direct",
      second: "moving_average_28",
      metric: "wape",
      point: -0.01,
      ci_low: -0.02,
      ci_high: 0,
      verdict: "mejora real",
    },
    {
      first: "lightgbm_lag28",
      second: "moving_average_28",
      metric: "wape",
      point: 0.01,
      ci_low: 0,
      ci_high: 0.02,
      verdict: "empeora",
    },
  ];
  const eur = forestRows(synthetic, "eur");
  const wape = forestRows(synthetic, "wape");
  assert.deepStrictEqual(
    eur.map((r) => r.verdict),
    ["No concluyente", "No concluyente"]
  );
  assert.deepStrictEqual(
    wape.map((r) => r.verdict),
    ["No concluyente", "No concluyente"]
  );
});

test("CA4: forestRows clasifica 'Empeora' según el sentido de cada métrica", () => {
  const synthetic = loadSummary();
  synthetic.bootstrap = [
    {
      first: "naive",
      second: "moving_average_28",
      metric: "eur",
      point: -500,
      ci_low: -900,
      ci_high: -100,
      verdict: "ignorado",
    },
    {
      first: "naive",
      second: "moving_average_28",
      metric: "wape",
      point: 0.05,
      ci_low: 0.02,
      ci_high: 0.08,
      verdict: "ignorado",
    },
  ];
  const eur = forestRows(synthetic, "eur");
  const wape = forestRows(synthetic, "wape");
  assert.equal(eur.length, 1);
  assert.equal(eur[0].verdict, "Empeora");
  assert.equal(wape.length, 1);
  assert.equal(wape[0].verdict, "Empeora");
});

// CA3: forestScale en filas reales (asimétrica: 0 en < 10 % en € y > 85 % en WAPE).
test("CA3: forestScale ubica el 0 por debajo del 10 % en € y por encima del 85 % en WAPE", () => {
  const eurScale = forestScale(forestRows(SUMMARY, "eur"));
  const zeroEurPct = eurScale.toPct(0);
  assert.ok(eurScale.domain[0] <= 0 && eurScale.domain[1] >= 21095, "dominio € debe cubrir 0 y el máximo IC");
  assert.ok(zeroEurPct > 0 && zeroEurPct < 10, `0 € debe caer en (0, 10) %, recibido ${zeroEurPct}`);
  assert.ok(
    eurScale.toPct(21095.39) > 90 && eurScale.toPct(21095.39) < 100,
    "máximo IC € debe quedar en (90, 100) %"
  );

  const wapeScale = forestScale(forestRows(SUMMARY, "wape"));
  const zeroWapePct = wapeScale.toPct(0);
  assert.ok(
    wapeScale.domain[0] <= -0.0271 && wapeScale.domain[1] >= 0.0002,
    "dominio WAPE debe cubrir el rango de IC"
  );
  assert.ok(zeroWapePct > 85 && zeroWapePct < 100, `0 WAPE debe caer en (85, 100) %, recibido ${zeroWapePct}`);
});

// CA3: bordes de forestScale (lista vacía, todo a 0, ancho 0 no nulo).
test("CA3: forestScale con lista vacía devuelve dominio finito que contiene el 0", () => {
  const scale = forestScale([]);
  assert.ok(Number.isFinite(scale.domain[0]) && Number.isFinite(scale.domain[1]), "dominio finito");
  assert.ok(scale.domain[0] <= 0 && scale.domain[1] >= 0, "el 0 debe estar dentro del dominio");
  assert.ok(scale.domain[0] < scale.domain[1], "ancho del dominio positivo");
  const zeroPct = scale.toPct(0);
  assert.ok(Number.isFinite(zeroPct) && zeroPct >= 0 && zeroPct <= 100, `toPct(0) en [0, 100]: ${zeroPct}`);
});

test("CA3: forestScale con todo a 0 devuelve dominio finito que contiene el 0", () => {
  const scale = forestScale([{ low: 0, high: 0 }]);
  assert.ok(Number.isFinite(scale.domain[0]) && Number.isFinite(scale.domain[1]), "dominio finito");
  assert.ok(scale.domain[0] <= 0 && scale.domain[1] >= 0, "el 0 debe estar dentro del dominio");
  assert.ok(scale.domain[0] < scale.domain[1], "ancho del dominio positivo");
  const zeroPct = scale.toPct(0);
  assert.ok(Number.isFinite(zeroPct) && zeroPct >= 0 && zeroPct <= 100, `toPct(0) en [0, 100]: ${zeroPct}`);
});

test("CA3: forestScale con intervalo de ancho 0 distinto de 0 incluye el 0 y el punto", () => {
  const scale = forestScale([{ low: 5, high: 5 }]);
  assert.ok(scale.domain[0] <= 0 && scale.domain[1] >= 5, "dominio debe incluir 0 y 5");
  assert.ok(scale.toPct(0) >= 0 && scale.toPct(0) <= 100, "toPct(0) en [0, 100]");
  assert.ok(scale.toPct(5) >= 0 && scale.toPct(5) <= 100, "toPct(5) en [0, 100]");
  assert.ok(scale.toPct(5) > scale.toPct(0), "escala monótona creciente");
});

// Propiedad con semilla fija: todo dentro de [0, 100], 0 dentro y escala monótona.
test("propiedades de invariantes forestScale con semilla fija", () => {
  const rng = makeRng(20261223);
  for (let i = 0; i < 40; i++) {
    const n = 1 + Math.floor(rng() * 5);
    const rows = Array.from({ length: n }, () => {
      const a = (rng() - 0.5) * 1000;
      const b = a + rng() * 500;
      return { low: a, high: b };
    });
    const scale = forestScale(rows);
    assert.ok(
      Number.isFinite(scale.domain[0]) && Number.isFinite(scale.domain[1]),
      `iter ${i}: dominio finito`
    );
    assert.ok(scale.domain[0] <= 0 && scale.domain[1] >= 0, `iter ${i}: 0 dentro del dominio`);
    assert.ok(scale.domain[0] < scale.domain[1], `iter ${i}: dominio con ancho positivo`);

    const z = scale.toPct(0);
    assert.ok(Number.isFinite(z) && z >= 0 && z <= 100, `iter ${i}: toPct(0) en [0, 100] (${z})`);

    for (const r of rows) {
      const pl = scale.toPct(r.low);
      const ph = scale.toPct(r.high);
      assert.ok(pl >= 0 && pl <= 100, `iter ${i}: toPct(low) en [0, 100] (${pl})`);
      assert.ok(ph >= 0 && ph <= 100, `iter ${i}: toPct(high) en [0, 100] (${ph})`);
      if (r.low < r.high) {
        assert.ok(pl < ph, `iter ${i}: toPct debe ser estrictamente monótona`);
      }
    }
  }
});
