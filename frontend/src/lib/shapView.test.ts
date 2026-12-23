// Tests de shapView: formatos, ordenación SHAP y escala en multiplicadores (T2b: CA9–CA13, CA17).
// Compatible con Node 22 (`node --test --experimental-strip-types`): sin `enum` e imports con `.ts`.

import assert from "node:assert/strict";
import { test } from "node:test";

import type { ExplainResponse, ShapDailyRow, ShapSummaryItem } from "../types/api.ts";
import {
  LN2,
  dailyView,
  factorScale,
  formatDayOption,
  formatFactor,
  formatUnits,
  summaryView,
} from "./shapView.ts";

function makeSummaryItem(feature: string, meanShap: number): ShapSummaryItem {
  return {
    feature,
    value: "x",
    mean_shap: meanShap,
    factor: Math.exp(meanShap),
    mean_abs_shap: Math.abs(meanShap),
  };
}

function makeExplain26(): ExplainResponse {
  const features = [
    "last_sales",
    "mean_7",
    "mean_28",
    "mean_56",
    "std_28",
    "zero_share_28",
    "days_since_last_sale",
    "same_wday_last",
    "same_wday_mean_4",
    "history_days",
    "item_id",
    "dept_id",
    "cat_id",
    "h",
    "sell_price",
    "price_change_pct",
    "price_rel_max",
    "days_since_launch",
    "wday",
    "month",
    "week_of_year",
    "day_of_month",
    "snap_CA",
    "event_name_1",
    "event_type_1",
    "is_event",
  ];
  // Valores crecientes por índice para que las 10 mayores sean predecibles.
  const summary: ShapSummaryItem[] = features.map((feature, i) => {
    const sign = i % 2 === 0 ? 1 : -1;
    return makeSummaryItem(feature, sign * (i + 1) * 0.1);
  });

  const dailyRow: ShapDailyRow = {
    date: "2016-05-23",
    h: 1,
    base_value: -0.5,
    raw_score: 0.4,
  };
  features.forEach((feature, i) => {
    const sign = i % 2 === 0 ? 1 : -1;
    dailyRow[`phi_${feature}`] = sign * (i + 1) * 0.1;
  });

  return {
    id: "CA_1_FOODS_3_090",
    base_value: -0.5,
    mean_forecast: 1.49,
    summary,
    daily: [dailyRow],
  };
}

// Generador pseudoaleatorio determinista (LCG de 32 bits) para tests de propiedad.
function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

// --- formatUnits (CA10, CA15, CA16, CA17) ---

test("CA17: formatUnits formatea enteros, decimales, cero, valores pequeños y miles", () => {
  assert.equal(formatUnits(49.13), "49,1 uds");
  assert.equal(formatUnits(0), "0,0 uds");
  assert.equal(formatUnits(0.049), "< 0,1 uds");
  assert.equal(formatUnits(0.05), "0,1 uds");
  assert.equal(formatUnits(1234.56), "1.234,6 uds");
});

// --- formatFactor (CA11, CA13, CA17) ---

test("CA17: formatFactor formatea multiplicadores y valores menores que 0,005", () => {
  assert.equal(formatFactor(4.21), "×4,21");
  assert.equal(formatFactor(0.85), "×0,85");
  assert.equal(formatFactor(1), "×1,00");
  assert.equal(formatFactor(0.0049), "< ×0,01");
  assert.equal(formatFactor(0.005), "×0,01");
  assert.equal(formatFactor(0), "×0,00");
});

// --- formatDayOption (CA9) ---

test("CA9: formatDayOption usa UTC en dos zonas horarias opuestas y restaura TZ", () => {
  const originalTz = process.env.TZ;
  const zones = ["America/Los_Angeles", "Pacific/Kiritimati"];
  const offsets: number[] = [];

  try {
    for (const tz of zones) {
      process.env.TZ = tz;
      const offset = new Date("2016-05-23T00:00:00Z").getTimezoneOffset();
      offsets.push(offset);

      assert.equal(formatDayOption("2016-05-23", 49.13), "Lun 23 may · 49,1 uds");
      assert.equal(formatDayOption("2016-06-19", 0), "Dom 19 jun · 0,0 uds");
      assert.equal(formatDayOption("2016-02-29", 0.049), "Lun 29 feb · < 0,1 uds");
      assert.equal(formatDayOption("2016-01-01", 1234.56), "Vie 1 ene · 1.234,6 uds");
    }
  } finally {
    if (originalTz === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = originalTz;
    }
  }

  assert.notEqual(
    offsets[0],
    offsets[1],
    "La zona horaria efectiva debe cambiar entre America/Los_Angeles y Pacific/Kiritimati",
  );
});

// --- summaryView (CA12) ---

test("CA12: summaryView devuelve las 10 mayores de 26 con total 26 sin mutar la respuesta", () => {
  const explanation = makeExplain26();
  const snapshot = structuredClone(explanation);

  const view = summaryView(explanation);

  assert.equal(view.total, 26);
  assert.equal(view.rows.length, 10);
  // Índices 25..16 (de mayor |phi| a menor).
  assert.equal(view.rows[0].feature, "is_event");
  assert.equal(view.rows[0].phi, -2.6);
  assert.equal(view.rows[1].feature, "event_type_1");
  assert.equal(view.rows[1].phi, 2.5);
  assert.equal(view.rows[9].feature, "price_rel_max");
  assert.equal(view.rows[9].phi, 17 * 0.1);
  assert.deepStrictEqual(explanation, snapshot);
});

test("CA12: summaryView con 3 variables devuelve 3 filas y total 3", () => {
  const explanation: ExplainResponse = {
    id: "CA_1_FOODS_3_001",
    base_value: 0,
    mean_forecast: 1,
    summary: [
      makeSummaryItem("mean_28", 0.5),
      makeSummaryItem("item_id", -1.2),
      makeSummaryItem("sell_price", 0.2),
    ],
    daily: [],
  };

  const view = summaryView(explanation);

  assert.equal(view.total, 3);
  assert.deepStrictEqual(
    view.rows.map((r) => r.feature),
    ["item_id", "mean_28", "sell_price"],
  );
});

test("CA12: summaryView ordena negativo grande delante de positivo menor y desempata por feature", () => {
  const explanation: ExplainResponse = {
    id: "CA_1_FOODS_3_002",
    base_value: 0,
    mean_forecast: 1,
    summary: [
      makeSummaryItem("zeta", 1.0),
      makeSummaryItem("alfa", -1.0),
      makeSummaryItem("beta", 1.5),
      makeSummaryItem("gamma", -2.0),
    ],
    daily: [],
  };

  const view = summaryView(explanation);

  assert.equal(view.total, 4);
  assert.deepStrictEqual(
    view.rows.map((r) => r.feature),
    ["gamma", "beta", "alfa", "zeta"],
  );
});

// --- dailyView (CA9, CA12) ---

test("CA12: dailyView devuelve las 10 mayores de 26 con total 26 sin mutar la respuesta", () => {
  const explanation = makeExplain26();
  const snapshot = structuredClone(explanation);

  const view = dailyView(explanation, 0);

  assert.equal(view.total, 26);
  assert.equal(view.rows.length, 10);
  assert.equal(view.rows[0].feature, "is_event");
  assert.equal(view.rows[0].phi, -2.6);
  assert.equal(view.rows[1].feature, "event_type_1");
  assert.equal(view.rows[1].phi, 2.5);
  assert.equal(view.rows[9].feature, "price_rel_max");
  assert.equal(view.rows[9].phi, 17 * 0.1);
  assert.deepStrictEqual(explanation, snapshot);
});

test("CA12: dailyView con 3 variables excluye metadatos, incluye phi_h y ordena con desempate", () => {
  const dailyRow: ShapDailyRow = {
    date: "2016-05-23",
    h: 5,
    base_value: 10,
    raw_score: -10,
    phi_h: -1.0,
    phi_mean_28: 1.0,
    phi_item_id: -2.0,
  };
  const explanation: ExplainResponse = {
    id: "CA_1_FOODS_3_003",
    base_value: 10,
    mean_forecast: 0.5,
    summary: [],
    daily: [dailyRow],
  };

  const view = dailyView(explanation, 0);

  assert.equal(view.total, 3);
  assert.deepStrictEqual(
    view.rows.map((r) => r.feature),
    ["item_id", "h", "mean_28"],
  );
  const features = view.rows.map((r) => r.feature);
  assert.equal(features.includes("date"), false);
  assert.equal(features.includes("raw_score"), false);
  assert.equal(features.includes("base_value"), false);
  assert.equal(view.rows[1].factor, Math.exp(-1.0));
});

test("CA12: dailyView con índice fuera de rango devuelve vacío", () => {
  const explanation = makeExplain26();
  assert.deepStrictEqual(dailyView(explanation, -1), { rows: [], total: 0 });
  assert.deepStrictEqual(dailyView(explanation, 1), { rows: [], total: 0 });
  // Comprueba que un índice válido sí devuelve datos (evita falso verde con stub vacío).
  assert.equal(dailyView(explanation, 0).total, 26);
});

// --- factorScale (CA11) ---

test("CA11: factorScale para ×4,21 y ×0,85 produce marcas ×0,5, ×1, ×2 y ×4", () => {
  const phis = [Math.log(4.21), Math.log(0.85)];
  const scale = factorScale(phis);

  assert.deepStrictEqual(
    scale.ticks.map((t) => t.label),
    ["×0,5", "×1", "×2", "×4"],
  );
  assert.equal(scale.ticks[0].phi, -LN2);
  assert.equal(scale.ticks[1].phi, 0);
  assert.equal(scale.ticks[2].phi, LN2);
  assert.equal(scale.ticks[3].phi, 2 * LN2);
  assert.ok(scale.domain[0] <= Math.min(-LN2, Math.log(0.85)));
  assert.ok(scale.domain[1] >= Math.max(LN2, Math.log(4.21)));
});

test("CA11: factorScale con lista vacía o valores cercanos a 0 incluye ×0,5, ×1 y ×2", () => {
  for (const phis of [[], [0.01, -0.02]]) {
    const scale = factorScale(phis);
    assert.deepStrictEqual(
      scale.ticks.map((t) => t.label),
      ["×0,5", "×1", "×2"],
    );
    assert.ok(scale.domain[0] <= -LN2);
    assert.ok(scale.domain[1] >= LN2);
  }
});

test("CA11: factorScale con ×0,06 no supera 7 marcas y siempre incluye ×1", () => {
  const phiLow = Math.log(0.06);
  const scale = factorScale([phiLow]);

  // ×0,06 queda justo por debajo de ×0,0625 (2^-4): caben las 6 marcas de 2^-4 a 2^1.
  assert.deepStrictEqual(
    scale.ticks.map((t) => t.label),
    ["×0,0625", "×0,125", "×0,25", "×0,5", "×1", "×2"],
  );
  assert.ok(scale.domain[0] <= phiLow);
  assert.ok(scale.domain[1] >= LN2);
});

test("CA11: factorScale respeta maxTicks = 3 con rango amplio e incluye ×1", () => {
  const phis = [Math.log(0.01), Math.log(100)];
  const scale = factorScale(phis, 3);

  // Potencias de 2 en ×0,01–×100: paso 1 → 13 marcas, paso 2 → 7, paso 4 → 3.
  assert.deepStrictEqual(
    scale.ticks.map((t) => t.label),
    ["×0,0625", "×1", "×16"],
  );
  assert.ok(scale.domain[0] <= phis[0]);
  assert.ok(scale.domain[1] >= phis[1]);
});

test("CA11: propiedad con semilla fija de factorScale (cobertura, ×1 y monotonía)", () => {
  const rng = makeRng(20261223);

  for (let i = 0; i < 40; i += 1) {
    const count = 1 + Math.floor(rng() * 12);
    const phis = Array.from({ length: count }, () => (rng() - 0.5) * 12);
    const maxTicks = 3 + Math.floor(rng() * 7);
    const scale = factorScale(phis, maxTicks);

    for (const phi of phis) {
      assert.ok(
        phi >= scale.domain[0] && phi <= scale.domain[1],
        `φ=${phi} fuera del dominio [${scale.domain[0]}, ${scale.domain[1]}]`,
      );
    }
    assert.ok(scale.domain[0] <= -LN2, "El dominio debe incluir ×0,5");
    assert.ok(scale.domain[1] >= LN2, "El dominio debe incluir ×2");
    assert.ok(
      scale.ticks.some((t) => t.label === "×1" && t.phi === 0),
      "Las marcas deben incluir ×1",
    );
    assert.ok(
      scale.ticks.length <= maxTicks,
      `Demasiadas marcas (${scale.ticks.length} > ${maxTicks})`,
    );
    assert.ok(
      scale.ticks.every((t) => t.phi >= scale.domain[0] && t.phi <= scale.domain[1]),
      "Las marcas deben quedar dentro del dominio",
    );
    for (let j = 1; j < scale.ticks.length; j += 1) {
      assert.ok(
        scale.ticks[j].phi > scale.ticks[j - 1].phi,
        "Las marcas deben crecer estrictamente en φ",
      );
    }
  }
});
