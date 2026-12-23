// Tests de la escala vertical de las minigráficas (T2a: sparklineMax).
// Compatible con Node 22 (`node --test --experimental-strip-types`): sin `enum` e imports con `.ts`.

import assert from "node:assert/strict";
import { test } from "node:test";

import type { ForecastSeriesItem } from "../types/api.ts";
import { sparklineMax } from "./productList.ts";

function buildSeries(
  historySales: number[] | null,
  forecastMeans: number[],
): ForecastSeriesItem {
  return {
    id: "FOODS_3_090_CA_1_evaluation",
    item_id: "FOODS_3_090",
    cat_id: "FOODS",
    tau: 0.75,
    days_since_last_sale: 0,
    warning: null,
    history:
      historySales === null
        ? null
        : historySales.map((sales, idx) => ({
            date: `2016-04-${String(idx + 1).padStart(2, "0")}`,
            sales,
          })),
    forecast: forecastMeans.map((mean, idx) => ({
      date: `2016-05-${String(idx + 1).padStart(2, "0")}`,
      h: idx + 1,
      mean,
      lo_80: 0,
      hi_80: Math.max(1, mean),
      order_qty: Math.ceil(mean),
    })),
  };
}

test("sparklineMax devuelve 1 cuando todas las ventas y previsiones son menores que 1", () => {
  assert.equal(sparklineMax(buildSeries([0, 0, 0.2], [0, 0.05, 0.99])), 1);
  assert.equal(sparklineMax(buildSeries([0, 0], [0, 0])), 1);
});

test("sparklineMax devuelve el máximo real cuando la venta histórica supera 1", () => {
  assert.equal(sparklineMax(buildSeries([0, 3.5, 1.2], [0.1, 0.4])), 3.5);
});

test("sparklineMax devuelve el máximo real cuando la previsión media supera 1", () => {
  assert.equal(sparklineMax(buildSeries([0, 0.5], [1.1, 4.25, 2.0])), 4.25);
});

test("sparklineMax devuelve 1 con listas vacías o historia nula", () => {
  assert.equal(sparklineMax(buildSeries([], [])), 1);
  assert.equal(sparklineMax(buildSeries(null, [])), 1);
  assert.equal(sparklineMax(buildSeries(null, [0.4])), 1);
  assert.equal(sparklineMax(buildSeries([], [2.75])), 2.75);
});
