// Tests de filtrado, ordenación, paginación, totales y estado de la lista (T2a: CA1, CA2, CA3, CA6).
// Compatible con Node 22 (`node --test --experimental-strip-types`): sin `enum` e imports con `.ts`.

import assert from "node:assert/strict";
import { test } from "node:test";

import type { ForecastSeriesItem, SeriesListItem } from "../types/api.ts";
import {
  PAGE_SIZE,
  featuredLabel,
  filterProducts,
  forecastTotals,
  listState,
  paginate,
  sortAlerts,
} from "./productList.ts";

const SAMPLE_ITEMS: SeriesListItem[] = [
  {
    id: "CA_1_FOODS_3_524",
    item_id: "FOODS_3_524",
    cat_id: "FOODS",
    days_since_last_sale: 52,
    warning: "Sin ventas en 52 días.",
  },
  {
    id: "CA_1_HOBBIES_1_210",
    item_id: "HOBBIES_1_210",
    cat_id: "HOBBIES",
    days_since_last_sale: 836,
    warning: "Sin ventas en 836 días.",
  },
  {
    id: "CA_1_HOUSEHOLD_1_001",
    item_id: "HOUSEHOLD_1_001",
    cat_id: "HOUSEHOLD",
    days_since_last_sale: null,
    warning: null,
  },
  {
    id: "CA_1_FOODS_3_024",
    item_id: "FOODS_3_024",
    cat_id: "FOODS",
    days_since_last_sale: 52,
    warning: "Sin ventas en 52 días.",
  },
];

// --- PAGE_SIZE ---

test("CA2: PAGE_SIZE es 50", () => {
  assert.equal(PAGE_SIZE, 50);
});

// --- filterProducts ---

test("CA2: filterProducts filtra por categoría y búsqueda con espacios y minúsculas", () => {
  const byCat = filterProducts(SAMPLE_ITEMS, "FOODS", "");
  assert.deepStrictEqual(
    byCat.map((item) => item.item_id),
    ["FOODS_3_524", "FOODS_3_024"],
  );

  const byTerm = filterProducts(SAMPLE_ITEMS, "ALL", "  foods_3_024  ");
  assert.deepStrictEqual(
    byTerm.map((item) => item.item_id),
    ["FOODS_3_024"],
  );
});

test("CA2: filterProducts devuelve lista vacía si no hay coincidencias y no muta el original", () => {
  const snapshot = structuredClone(SAMPLE_ITEMS);
  assert.deepStrictEqual(filterProducts(SAMPLE_ITEMS, "HOBBIES", "FOODS"), []);
  assert.deepStrictEqual(filterProducts(SAMPLE_ITEMS, "ALL", "NO_EXISTE"), []);
  assert.deepStrictEqual(SAMPLE_ITEMS, snapshot);
});

// --- sortAlerts ---

test("CA1: sortAlerts ordena por días desc., null al final y desempate por item_id sin mutar", () => {
  const snapshot = structuredClone(SAMPLE_ITEMS);
  const sorted = sortAlerts(SAMPLE_ITEMS);

  assert.deepStrictEqual(
    sorted.map((item) => item.item_id),
    ["HOBBIES_1_210", "FOODS_3_024", "FOODS_3_524", "HOUSEHOLD_1_001"],
  );
  assert.deepStrictEqual(SAMPLE_ITEMS, snapshot);
});

// --- paginate ---

test("CA2: paginate con 0 elementos devuelve página 1 de 1, de 0 a 0", () => {
  assert.deepStrictEqual(paginate([], 1), {
    rows: [],
    page: 1,
    pageCount: 1,
    from: 0,
    to: 0,
    total: 0,
  });
});

test("CA2: paginate con 3.049 elementos tiene 61 páginas y 49 filas en la última", () => {
  const all = Array.from({ length: 3049 }, (_, i) => i + 1);

  const page2 = paginate(all, 2);
  assert.equal(page2.page, 2);
  assert.equal(page2.pageCount, 61);
  assert.equal(page2.from, 51);
  assert.equal(page2.to, 100);
  assert.equal(page2.total, 3049);
  assert.equal(page2.rows.length, 50);
  assert.equal(page2.rows[0], 51);
  assert.equal(page2.rows[49], 100);

  const lastPage = paginate(all, 61);
  assert.equal(lastPage.page, 61);
  assert.equal(lastPage.pageCount, 61);
  assert.equal(lastPage.from, 3001);
  assert.equal(lastPage.to, 3049);
  assert.equal(lastPage.total, 3049);
  assert.equal(lastPage.rows.length, 49);
  assert.equal(lastPage.rows[0], 3001);
  assert.equal(lastPage.rows[48], 3049);
});

test("CA2: paginate acota página 0, negativa y demasiado alta a [1, pageCount]", () => {
  const items = Array.from({ length: 120 }, (_, i) => i + 1);

  const zero = paginate(items, 0);
  assert.equal(zero.page, 1);
  assert.equal(zero.from, 1);
  assert.equal(zero.to, 50);

  const negative = paginate(items, -5);
  assert.equal(negative.page, 1);
  assert.equal(negative.from, 1);
  assert.equal(negative.to, 50);

  const tooHigh = paginate(items, 999);
  assert.equal(tooHigh.page, 3);
  assert.equal(tooHigh.pageCount, 3);
  assert.equal(tooHigh.from, 101);
  assert.equal(tooHigh.to, 120);
  assert.equal(tooHigh.rows.length, 20);
});

// --- forecastTotals ---

test("CA3/CA6: forecastTotals suma mean y order_qty a mano", () => {
  const series: ForecastSeriesItem = {
    id: "CA_1_FOODS_3_524",
    item_id: "FOODS_3_524",
    cat_id: "FOODS",
    tau: 0.75,
    days_since_last_sale: 52,
    warning: "Sin ventas en 52 días.",
    forecast: [
      { date: "2016-05-23", h: 1, mean: 1.25, lo_80: 0, hi_80: 3, order_qty: 2 },
      { date: "2016-05-24", h: 2, mean: 0.5, lo_80: 0, hi_80: 2, order_qty: 1 },
      { date: "2016-05-25", h: 3, mean: 2.75, lo_80: 1, hi_80: 5, order_qty: 4 },
    ],
    history: null,
  };
  const totals = forecastTotals(series);
  assert.equal(totals.mean, 4.5);
  assert.equal(totals.order, 7);

  const emptyTotals = forecastTotals({ ...series, forecast: [] });
  assert.deepStrictEqual(emptyTotals, { mean: 0, order: 0 });
});

// --- listState ---

test("CA1: listState resuelve null según el estado de conexión", () => {
  assert.equal(listState("waking", null), "waking");
  assert.equal(listState("error", null), "error");
  assert.equal(listState("partial", null), "error");
  assert.equal(listState("ready", null), "error");
});

test("CA1: listState prioriza los datos recibidos sobre el estado global de conexión", () => {
  assert.equal(listState("ready", []), "empty");
  assert.equal(listState("error", []), "empty");
  assert.equal(listState("partial", [SAMPLE_ITEMS[0]]), "ready");
  assert.equal(listState("waking", [SAMPLE_ITEMS[0]]), "ready");
});

// --- featuredLabel ---

test("Auditoría: featuredLabel toma los días sin ventas de las alertas y nunca los inventa", () => {
  assert.equal(featuredLabel("FOODS_3_524", SAMPLE_ITEMS), "FOODS_3_524 (52 días sin ventas)");
  assert.equal(featuredLabel("HOBBIES_1_210", SAMPLE_ITEMS), "HOBBIES_1_210 (836 días sin ventas)");
  assert.equal(featuredLabel("HOUSEHOLD_1_001", SAMPLE_ITEMS), "HOUSEHOLD_1_001");
  assert.equal(featuredLabel("FOODS_3_524", null), "FOODS_3_524");
  assert.equal(featuredLabel("FOODS_3_524", []), "FOODS_3_524");
  assert.equal(featuredLabel("FOODS_3_090", SAMPLE_ITEMS), "FOODS_3_090 (el más vendido)");
});
