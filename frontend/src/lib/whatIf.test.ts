// Tests de lógica pura del simulador What-If (T3: CA2, CA3, CA7).
// Compatible con Node 22 (`node --test --experimental-strip-types`): sin `enum` e imports con `.ts`.
// Cifras esperadas tomadas de la tabla de `docs/tareas/9.3.md` (calculadas aparte desde el resumen).

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import type { BacktestSummary, OrderPolicySweep } from "../types/api.ts";
import {
  MARGIN_LIMITS,
  OVERSTOCK_LIMITS,
  curvePoint,
  defaultAssumptions,
  whatIf,
} from "./whatIf.ts";

const AQUI = dirname(fileURLToPath(import.meta.url));
const RESUMEN_PATH = join(AQUI, "../../../docs/resultados/resumen_backtesting.json");

function loadSummary(): BacktestSummary {
  return JSON.parse(readFileSync(RESUMEN_PATH, "utf8")) as BacktestSummary;
}

const SWEEP: OrderPolicySweep = loadSummary().order_policy_sweep;
const TOL_EUR = 0.01;
const TOL_PCT = 0.01;
const TOL_TAU = 0.0001;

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

// CA3: límites de los controles.
test("límites de margen y sobrestock coinciden con la spec", () => {
  assert.deepStrictEqual(MARGIN_LIMITS, { min: 5, max: 70, step: 1 });
  assert.deepStrictEqual(OVERSTOCK_LIMITS, { min: 1, max: 30, step: 1 });
});

// CA2 / CA3: supuestos base enteros y en el orden de la respuesta.
test("defaultAssumptions devuelve enteros en el orden de la respuesta", () => {
  const defaults = defaultAssumptions(SWEEP);
  assert.deepStrictEqual(Object.keys(defaults), Object.keys(SWEEP.assumptions));
  assert.deepStrictEqual(defaults, {
    FOODS: { marginPct: 30, overstockPct: 10 },
    HOUSEHOLD: { marginPct: 35, overstockPct: 3 },
    HOBBIES: { marginPct: 40, overstockPct: 3 },
  });
});

// CA2: tabla exacta de valores base por categoría.
const BASE_CASES = [
  {
    category: "FOODS",
    marginPct: 30,
    overstockPct: 10,
    tau: 0.75,
    meanCost: 32759.08,
    bestLevel: 0.75,
    bestCost: 28868.58,
    saving: 3890.5,
    savingPct: 11.88,
  },
  {
    category: "HOUSEHOLD",
    marginPct: 35,
    overstockPct: 3,
    tau: 0.9211,
    meanCost: 19309.94,
    bestLevel: 0.921,
    bestCost: 9822.93,
    saving: 9487.01,
    savingPct: 49.13,
  },
  {
    category: "HOBBIES",
    marginPct: 40,
    overstockPct: 3,
    tau: 0.9302,
    meanCost: 12580.17,
    bestLevel: 0.93,
    bestCost: 6105.86,
    saving: 6474.31,
    savingPct: 51.46,
  },
];

for (const c of BASE_CASES) {
  test(`whatIf reproduce la tabla de CA2 para ${c.category} (${c.marginPct}/${c.overstockPct})`, () => {
    const res = whatIf(SWEEP, c.category, {
      marginPct: c.marginPct,
      overstockPct: c.overstockPct,
    });
    assertClose(res.tau, c.tau, TOL_TAU, `${c.category} tau`);
    assert.ok(res.mean !== null, `${c.category}: mean no debe ser null`);
    assertClose(res.mean.cost, c.meanCost, TOL_EUR, `${c.category} coste medio`);
    assert.ok(res.best !== null, `${c.category}: best no debe ser null`);
    assert.ok(res.best.level !== null, `${c.category}: debe ganar un cuantil`);
    assertClose(res.best.level, c.bestLevel, 0.001, `${c.category} nivel más barato`);
    assertClose(res.best.cost, c.bestCost, TOL_EUR, `${c.category} coste más barato`);
    assertClose(res.saving, c.saving, TOL_EUR, `${c.category} ahorro`);
    assertClose(res.savingPct, c.savingPct, TOL_PCT, `${c.category} % ahorro`);
    assert.equal(res.belowTrained, false, `${c.category}: no debe estar por debajo de min(levels)`);
    assert.equal(res.costs.length, 6, `${c.category}: debe devolver las 6 políticas`);
  });
}

test("los tres ahorros base suman 19.851,82 €", () => {
  const total = BASE_CASES.reduce(
    (sum, c) => sum + whatIf(SWEEP, c.category, { marginPct: c.marginPct, overstockPct: c.overstockPct }).saving,
    0
  );
  assertClose(total, 19851.82, TOL_EUR, "suma de ahorros base");
});

// CA2: escenarios fuera de la base y frontera de belowTrained.
test("FOODS 5/30: gana la media, ahorro 0 y belowTrained", () => {
  const res = whatIf(SWEEP, "FOODS", { marginPct: 5, overstockPct: 30 });
  assertClose(res.tau, 0.1429, TOL_TAU, "FOODS 5/30 tau");
  assert.ok(res.best !== null, "best no debe ser null");
  assert.equal(res.best.level, null, "con 5/30 debe ganar la media");
  assertClose(res.saving, 0, TOL_EUR, "FOODS 5/30 ahorro");
  assertClose(res.savingPct, 0, TOL_PCT, "FOODS 5/30 % ahorro");
  assert.equal(res.belowTrained, true);
});

test("FOODS 29/10: frontera justo por debajo de 0,75 es belowTrained y gana 0,75", () => {
  const res = whatIf(SWEEP, "FOODS", { marginPct: 29, overstockPct: 10 });
  assertClose(res.tau, 0.7436, TOL_TAU, "FOODS 29/10 tau");
  assert.equal(res.belowTrained, true);
  assert.ok(res.best !== null, "best no debe ser null");
  assert.equal(res.best.level, 0.75);
  assertClose(res.saving, 3556.38, TOL_EUR, "FOODS 29/10 ahorro");
});

test("FOODS 30/10: frontera exacta en 0,75 no es belowTrained", () => {
  const res = whatIf(SWEEP, "FOODS", { marginPct: 30, overstockPct: 10 });
  assert.equal(res.tau, 0.75);
  assert.equal(res.belowTrained, false);
});

test("HOBBIES 70/1: gana nivel 0,975 con ahorro 17.214,42 € (82,90 %)", () => {
  const res = whatIf(SWEEP, "HOBBIES", { marginPct: 70, overstockPct: 1 });
  assert.ok(res.best !== null, "best no debe ser null");
  assert.equal(res.best.level, 0.975);
  assertClose(res.saving, 17214.42, TOL_EUR, "HOBBIES 70/1 ahorro");
  assertClose(res.savingPct, 82.9, TOL_PCT, "HOBBIES 70/1 % ahorro");
  assert.equal(res.belowTrained, false);
});

// Borde: categoría inexistente.
test("categoría inexistente devuelve sin costes, ahorro 0 y ningún NaN", () => {
  const res = whatIf(SWEEP, "NO_EXISTE", { marginPct: 30, overstockPct: 10 });
  assert.deepStrictEqual(res.costs, []);
  assert.equal(res.mean, null);
  assert.equal(res.best, null);
  assert.equal(res.saving, 0);
  assert.equal(res.savingPct, 0);
  assert.ok(Number.isFinite(res.tau), "tau debe ser finito");
  assert.ok(Number.isFinite(res.ratio), "ratio debe ser finito");
  assert.ok(Number.isFinite(res.maxCost), "maxCost debe ser finito");
});

// Borde: savingPct cuando el coste medio es 0.
test("savingPct es 0 y finito cuando el coste medio es 0", () => {
  const zeroSweep: OrderPolicySweep = {
    levels: [0.75],
    rounding_rule: "nearest",
    assumptions: { FOODS: { stockout_margin: 0.3, overstock_rate: 0.1, tau: 0.75 } },
    rows: [
      {
        policy: "mean",
        level: null,
        cat_id: "FOODS",
        backtest_window: "W1",
        shortage_value_eur: 0,
        excess_value_eur: 0,
        n_rows: 10,
      },
      {
        policy: "q75",
        level: 0.75,
        cat_id: "FOODS",
        backtest_window: "W1",
        shortage_value_eur: 0,
        excess_value_eur: 0,
        n_rows: 10,
      },
    ],
  };
  const res = whatIf(zeroSweep, "FOODS", { marginPct: 30, overstockPct: 10 });
  assert.ok(res.mean !== null, "mean no debe ser null");
  assert.equal(res.mean.cost, 0);
  assert.equal(res.saving, 0);
  assert.equal(res.savingPct, 0);
  assert.ok(Number.isFinite(res.savingPct));
});

// CA7: curvePoint siempre sobre la curva y acotado a [1, 20].
const CURVE_CASES = [
  { input: 0.17, expectedRatio: 1, expectedTauPct: 50, outside: true },
  { input: 1, expectedRatio: 1, expectedTauPct: 50, outside: false },
  { input: 3, expectedRatio: 3, expectedTauPct: 75, outside: false },
  { input: 20, expectedRatio: 20, expectedTauPct: (20 / 21) * 100, outside: false },
  { input: 70, expectedRatio: 20, expectedTauPct: (20 / 21) * 100, outside: true },
];

for (const c of CURVE_CASES) {
  test(`curvePoint(${c.input}) acota a [${c.expectedRatio}] y mantiene el punto sobre la curva`, () => {
    const pt = curvePoint(c.input);
    assert.equal(pt.ratio, c.expectedRatio);
    assert.equal(pt.outside, c.outside);
    assertClose(pt.tauPct, c.expectedTauPct, 0.1, `tauPct para ratio ${c.input}`);
  });
}

// Propiedad con semilla fija dentro de los límites de los controles.
test("propiedades de invariantes whatIf con semilla fija", () => {
  const rng = makeRng(20261223);
  const categories = Object.keys(SWEEP.assumptions);
  const spanM = MARGIN_LIMITS.max - MARGIN_LIMITS.min + 1;
  const spanO = OVERSTOCK_LIMITS.max - OVERSTOCK_LIMITS.min + 1;

  for (let i = 0; i < 40; i++) {
    const category = categories[i % categories.length];
    const marginPct = MARGIN_LIMITS.min + Math.floor(rng() * spanM);
    const overstockPct = OVERSTOCK_LIMITS.min + Math.floor(rng() * spanO);
    const res = whatIf(SWEEP, category, { marginPct, overstockPct });

    assert.ok(res.tau > 0 && res.tau < 1, `iter ${i}: 0 < tau < 1 (recibido ${res.tau})`);
    assert.ok(res.saving >= 0, `iter ${i}: ahorro >= 0 (recibido ${res.saving})`);
    assert.ok(res.best !== null, `iter ${i}: best no debe ser null`);
    assert.ok(res.costs.length > 0, `iter ${i}: costs no debe estar vacío`);

    for (const c of res.costs) {
      assert.ok(res.best.cost <= c.cost + 1e-9, `iter ${i}: best debe ser <= ${c.policy}`);
      assertClose(c.stockout + c.overstock, c.cost, 1e-6, `iter ${i} ${c.policy} suma`);
    }

    if (marginPct < MARGIN_LIMITS.max) {
      const higher = whatIf(SWEEP, category, {
        marginPct: marginPct + 1,
        overstockPct,
      });
      assert.ok(
        higher.tau >= res.tau,
        `iter ${i}: subir margen debe no bajar tau (${marginPct} -> ${marginPct + 1})`
      );
    }
  }
});
