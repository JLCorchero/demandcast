// Tests de lógica pura del Resumen ejecutivo (T1b: CA6, CA7, CA9, CA11).
// Compatible con Node 22 (`node --test --experimental-strip-types`): sin `enum` e imports con `.ts`.
// Todas las cifras esperadas están escritas a mano desde `resumen_backtesting.json`.

import assert from "node:assert/strict";
import { test } from "node:test";

import { FALLBACK_SUMMARY } from "../data/fallbackSummary.ts";
import type { CategoryOverview, SeriesListItem } from "../types/api.ts";
import {
  costRatioRange,
  filterWarnings,
  interpolateSplit,
  policyView,
  savings,
} from "./policyToggle.ts";

const REAL_CATEGORIES: CategoryOverview[] = [
  {
    cat_id: "FOODS",
    n_series: 1437,
    n_warnings: 25,
    tau: 0.75,
    stockout_margin: 0.3,
    overstock_rate: 0.1,
    avg_days_since_last_sale: 2.35,
  },
  {
    cat_id: "HOUSEHOLD",
    n_series: 1047,
    n_warnings: 22,
    tau: 0.921052631579,
    stockout_margin: 0.35,
    overstock_rate: 0.03,
    avg_days_since_last_sale: 3.25,
  },
  {
    cat_id: "HOBBIES",
    n_series: 565,
    n_warnings: 15,
    tau: 0.93023255814,
    stockout_margin: 0.4,
    overstock_rate: 0.03,
    avg_days_since_last_sale: 5.68,
  },
];

const SAMPLE_WARNINGS: SeriesListItem[] = [
  {
    id: "HOBBIES_1_210_CA_1_evaluation",
    item_id: "HOBBIES_1_210",
    cat_id: "HOBBIES",
    days_since_last_sale: 836,
    warning: "Sin ventas en >= 28 días",
  },
  {
    id: "FOODS_3_524_CA_1_evaluation",
    item_id: "FOODS_3_524",
    cat_id: "FOODS",
    days_since_last_sale: 52,
    warning: "Sin ventas en >= 28 días",
  },
  {
    id: "HOUSEHOLD_1_001_CA_1_evaluation",
    item_id: "HOUSEHOLD_1_001",
    cat_id: "HOUSEHOLD",
    days_since_last_sale: 31,
    warning: "Sin ventas en >= 28 días",
  },
  {
    id: "FOODS_3_024_CA_1_evaluation",
    item_id: "FOODS_3_024",
    cat_id: "FOODS",
    days_since_last_sale: 52,
    warning: "Sin ventas en >= 28 días",
  },
];

// --- CA6: policyView ---

test("CA6: policyView('mean') devuelve 64.649 € (54.851 rotura + 9.798 sobrestock)", () => {
  const split = policyView(FALLBACK_SUMMARY, "mean");
  assert.equal(Math.round(split.cost), 64649);
  assert.equal(Math.round(split.stockout), 54851);
  assert.equal(Math.round(split.overstock), 9798);
  assert.ok(Math.abs(split.cost - 64649.18) <= 0.01);
  assert.ok(Math.abs(split.stockout - 54850.85) <= 0.01);
  assert.ok(Math.abs(split.overstock - 9798.34) <= 0.01);
});

test("CA6: policyView('optimal') devuelve 44.797 € (20.988 rotura + 23.810 sobrestock)", () => {
  const split = policyView(FALLBACK_SUMMARY, "optimal");
  assert.equal(Math.round(split.cost), 44797);
  assert.equal(Math.round(split.stockout), 20988);
  assert.equal(Math.round(split.overstock), 23810);
  assert.ok(Math.abs(split.cost - 44797.37) <= 0.01);
  assert.ok(Math.abs(split.stockout - 20987.81) <= 0.01);
  assert.ok(Math.abs(split.overstock - 23809.56) <= 0.01);
});

test("CA6: policyView('mean') lanza error claro si falta lightgbm_direct", () => {
  const withoutDirect = {
    ...FALLBACK_SUMMARY,
    models: FALLBACK_SUMMARY.models.filter((m) => m.model !== "lightgbm_direct"),
  };
  assert.throws(() => policyView(withoutDirect, "mean"), /lightgbm_direct/);
});

// --- CA6: savings ---

test("CA6: savings devuelve 19.852 €, 30,7 % e IC 18.644–21.095 €", () => {
  const result = savings(FALLBACK_SUMMARY);
  assert.equal(Math.round(result.eur), 19852);
  assert.ok(Math.abs(result.pct - 30.7) <= 0.05);
  assert.notEqual(result.ciLow, null);
  assert.notEqual(result.ciHigh, null);
  assert.equal(Math.round(result.ciLow ?? 0), 18644);
  assert.equal(Math.round(result.ciHigh ?? 0), 21095);
});

test("CA6: savings devuelve null en ciLow/ciHigh si falta la fila de bootstrap", () => {
  const withoutRow = {
    ...FALLBACK_SUMMARY,
    bootstrap: FALLBACK_SUMMARY.bootstrap.filter(
      (b) => !(b.metric === "eur" && b.second === "lightgbm_direct"),
    ),
  };
  const result = savings(withoutRow);
  assert.equal(Math.round(result.eur), 19852);
  assert.ok(Math.abs(result.pct - 30.7) <= 0.05);
  assert.equal(result.ciLow, null);
  assert.equal(result.ciHigh, null);
});

// --- CA7: interpolateSplit ---

test("CA7: interpolateSplit da extremos exactos en t=0 y t=1 y valor medio en t=0.5", () => {
  const from = { cost: 64649, stockout: 54851, overstock: 9798 };
  const to = { cost: 44797, stockout: 20988, overstock: 23809 };

  assert.deepStrictEqual(interpolateSplit(from, to, 0), from);
  assert.deepStrictEqual(interpolateSplit(from, to, 1), to);
  assert.deepStrictEqual(interpolateSplit(from, to, 0.5), {
    cost: 54723,
    stockout: 37919.5,
    overstock: 16803.5,
  });
});

test("CA7: interpolateSplit acota t fuera de rango (-1 y 2) a los extremos", () => {
  const from = { cost: 64649, stockout: 54851, overstock: 9798 };
  const to = { cost: 44797, stockout: 20988, overstock: 23809 };

  assert.deepStrictEqual(interpolateSplit(from, to, -1), from);
  assert.deepStrictEqual(interpolateSplit(from, to, 2), to);
});

test("CA7: stockout + overstock = cost para todo t en [0, 1]", () => {
  const from = { cost: 64649.18, stockout: 54850.85, overstock: 9798.33 };
  const to = { cost: 44797.37, stockout: 20987.81, overstock: 23809.56 };

  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const split = interpolateSplit(from, to, t);
    assert.ok(
      Math.abs(split.stockout + split.overstock - split.cost) <= 1e-6,
      `en t=${t}: ${split.stockout} + ${split.overstock} != ${split.cost}`,
    );
  }
});

// --- CA11: costRatioRange ---

test("CA11: costRatioRange devuelve 3,0× a 13,3× para las categorías reales", () => {
  const range = costRatioRange(REAL_CATEGORIES);
  assert.notEqual(range, null);
  assert.ok(Math.abs((range?.min ?? 0) - 3.0) <= 0.01);
  assert.ok(Math.abs((range?.max ?? 0) - 13.3333) <= 0.05);
});

test("CA11: costRatioRange devuelve null si la lista está vacía o todas tienen overstock_rate = 0", () => {
  assert.equal(costRatioRange([]), null);
  assert.equal(
    costRatioRange([{ ...REAL_CATEGORIES[0], overstock_rate: 0 }]),
    null,
  );
});

test("CA11: costRatioRange ignora categorías con overstock_rate = 0 sin producir Infinity", () => {
  const withZero = [
    ...REAL_CATEGORIES,
    { ...REAL_CATEGORIES[0], cat_id: "BAD", overstock_rate: 0 },
  ];
  const range = costRatioRange(withZero);
  assert.notEqual(range, null);
  assert.ok(Number.isFinite(range?.min));
  assert.ok(Number.isFinite(range?.max));
  assert.ok(Math.abs((range?.min ?? 0) - 3.0) <= 0.01);
  assert.ok(Math.abs((range?.max ?? 0) - 13.3333) <= 0.05);
});

// --- CA9: filterWarnings ---

test("CA9: filterWarnings filtra por categoría y búsqueda con espacios y minúsculas", () => {
  const byCat = filterWarnings(SAMPLE_WARNINGS, "FOODS", "");
  assert.deepStrictEqual(
    byCat.map((w) => w.item_id),
    ["FOODS_3_524", "FOODS_3_024"],
  );

  const byTerm = filterWarnings(SAMPLE_WARNINGS, "ALL", "  foods_3_024  ");
  assert.deepStrictEqual(
    byTerm.map((w) => w.item_id),
    ["FOODS_3_024"],
  );
});

test("CA9: filterWarnings devuelve lista vacía si no hay coincidencias", () => {
  assert.deepStrictEqual(filterWarnings(SAMPLE_WARNINGS, "HOBBIES", "FOODS"), []);
  assert.deepStrictEqual(filterWarnings(SAMPLE_WARNINGS, "ALL", "NO_EXISTE"), []);
});

test("CA9: filterWarnings no muta ni reordena la lista original", () => {
  const snapshot = structuredClone(SAMPLE_WARNINGS);
  const filtered = filterWarnings(SAMPLE_WARNINGS, "ALL", "");
  assert.deepStrictEqual(
    filtered.map((w) => w.item_id),
    ["HOBBIES_1_210", "FOODS_3_524", "HOUSEHOLD_1_001", "FOODS_3_024"],
  );
  assert.deepStrictEqual(SAMPLE_WARNINGS, snapshot);
});
