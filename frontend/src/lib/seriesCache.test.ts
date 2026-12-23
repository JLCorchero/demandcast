// Tests de caché de series y división en lotes para /forecast (T2a: CA3, CA4, CA5, CA6, CA8).
// Compatible con Node 22 (`node --test --experimental-strip-types`): sin `enum` e imports con `.ts`.

import assert from "node:assert/strict";
import { test } from "node:test";

import type { ForecastResponse, ForecastSeriesItem } from "../types/api.ts";
import { MAX_IDS_PER_REQUEST, chunkIds, createSeriesCache } from "./seriesCache.ts";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeIds(count: number, prefix = "CA_1_ITEM_"): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix}${String(i + 1).padStart(3, "0")}`);
}

function makeSeries(id: string): ForecastSeriesItem {
  return {
    id,
    item_id: id.replace(/^CA_1_/, ""),
    cat_id: "FOODS",
    tau: 0.75,
    days_since_last_sale: 40,
    warning: "Sin ventas en los últimos 40 días.",
    forecast: [{ date: "2016-05-23", h: 1, mean: 1.5, lo_80: 0, hi_80: 3, order_qty: 2 }],
    history: null,
  };
}

function makeResponse(ids: string[], intervalLevel = 0.8): ForecastResponse {
  return {
    origin: "2016-05-22",
    model_version: "b7d1819",
    interval_level: intervalLevel,
    rounding_rule: "nearest",
    series: ids.map(makeSeries),
  };
}

// --- chunkIds ---

test("CA3: MAX_IDS_PER_REQUEST es 100", () => {
  assert.equal(MAX_IDS_PER_REQUEST, 100);
});

test("CA3: chunkIds con 0, 1, 100 y 101 IDs", () => {
  assert.deepStrictEqual(chunkIds([]), []);
  assert.deepStrictEqual(chunkIds(["A"]), [["A"]]);

  const ids100 = makeIds(100);
  const chunks100 = chunkIds(ids100);
  assert.equal(chunks100.length, 1);
  assert.deepStrictEqual(chunks100[0], ids100);

  const ids101 = makeIds(101);
  const chunks101 = chunkIds(ids101);
  assert.equal(chunks101.length, 2);
  assert.equal(chunks101[0].length, 100);
  assert.deepStrictEqual(chunks101[1], [ids101[100]]);
});

test("CA3: chunkIds elimina duplicados manteniendo orden estable y respeta size", () => {
  assert.deepStrictEqual(chunkIds(["B", "A", "B", "C", "A"]), [["B", "A", "C"]]);
  assert.deepStrictEqual(chunkIds(["A", "B", "A", "C", "D"], 2), [
    ["A", "B"],
    ["C", "D"],
  ]);
});

// --- createSeriesCache ---

test("CA3/CA8: lote en vuelo + loadProduct de una alerta hace 1 sola llamada con los 62 IDs", async () => {
  const alertIds = makeIds(62, "CA_1_ALERT_");
  const calls: string[][] = [];
  const deferred = createDeferred<ForecastResponse>();

  const cache = createSeriesCache((ids) => {
    calls.push([...ids]);
    return deferred.promise;
  });

  const batchPromise = cache.load(alertIds);
  const productPromise = cache.loadProduct(alertIds[10], alertIds);

  assert.equal(calls.length, 1);
  assert.deepStrictEqual(calls[0], alertIds);

  deferred.resolve(makeResponse(alertIds, 0.8));
  const [batchMap, product] = await Promise.all([batchPromise, productPromise]);

  assert.equal(batchMap.size, 62);
  assert.equal(product.series.id, alertIds[10]);
  assert.equal(product.intervalLevel, 0.8);
  assert.equal(cache.peek(alertIds[10])?.series.id, alertIds[10]);
});

test("CA3/CA8: loadProduct de una alerta antes de pedir el lote y luego el lote hace 1 llamada con los 62 IDs", async () => {
  const alertIds = makeIds(62, "CA_1_ALERT_");
  const calls: string[][] = [];
  const deferred = createDeferred<ForecastResponse>();

  const cache = createSeriesCache((ids) => {
    calls.push([...ids]);
    return deferred.promise;
  });

  const productPromise = cache.loadProduct(alertIds[0], alertIds);
  const batchPromise = cache.load(alertIds);

  assert.equal(calls.length, 1);
  assert.deepStrictEqual(calls[0], alertIds);

  deferred.resolve(makeResponse(alertIds, 0.8));
  const [product, batchMap] = await Promise.all([productPromise, batchPromise]);

  assert.equal(product.series.id, alertIds[0]);
  assert.equal(batchMap.size, 62);
});

test("CA3/CA4/CA8: lote ya resuelto no hace llamadas adicionales en load ni en loadProduct", async () => {
  const alertIds = makeIds(62, "CA_1_ALERT_");
  const calls: string[][] = [];

  const cache = createSeriesCache((ids) => {
    calls.push([...ids]);
    return Promise.resolve(makeResponse(ids));
  });

  await cache.load(alertIds);
  assert.equal(calls.length, 1);

  await cache.load(alertIds);
  const product = await cache.loadProduct(alertIds[5], alertIds);

  assert.equal(calls.length, 1);
  assert.equal(product.series.id, alertIds[5]);
});

test("CA3/CA6: lote fallido rechaza con error claro, no queda en vuelo y el reintento hace 1 llamada", async () => {
  const alertIds = makeIds(3, "CA_1_ALERT_");
  const calls: string[][] = [];
  const firstDeferred = createDeferred<ForecastResponse>();

  const cache = createSeriesCache((ids) => {
    calls.push([...ids]);
    if (calls.length === 1) return firstDeferred.promise;
    return Promise.resolve(makeResponse(ids));
  });

  const firstLoad = cache.load(alertIds);
  firstDeferred.reject(new Error("API caída"));

  await assert.rejects(() => firstLoad, /API caída/);
  assert.equal(cache.peek(alertIds[0]), undefined);

  const retryMap = await cache.load(alertIds);
  assert.equal(calls.length, 2);
  assert.equal(retryMap.size, 3);
  assert.equal(cache.peek(alertIds[0])?.series.id, alertIds[0]);
});

test("CA5: producto que no es alerta hace 1 llamada de 1 ID y se cachea", async () => {
  const alertIds = makeIds(62, "CA_1_ALERT_");
  const calls: string[][] = [];

  const cache = createSeriesCache((ids) => {
    calls.push([...ids]);
    return Promise.resolve(makeResponse(ids));
  });

  const first = await cache.loadProduct("CA_1_NORMAL_1", alertIds);
  assert.equal(calls.length, 1);
  assert.deepStrictEqual(calls[0], ["CA_1_NORMAL_1"]);
  assert.equal(first.series.id, "CA_1_NORMAL_1");

  const second = await cache.loadProduct("CA_1_NORMAL_1", alertIds);
  assert.equal(calls.length, 1);
  assert.equal(second.series.id, "CA_1_NORMAL_1");
});

test("CA3: load deduplica IDs repetidos antes de llamar al fetch", async () => {
  const calls: string[][] = [];
  const cache = createSeriesCache((ids) => {
    calls.push([...ids]);
    return Promise.resolve(makeResponse(ids));
  });

  const map = await cache.load(["CA_1_A", "CA_1_B", "CA_1_A", "CA_1_B"]);
  assert.equal(calls.length, 1);
  assert.deepStrictEqual(calls[0], ["CA_1_A", "CA_1_B"]);
  assert.equal(map.size, 2);
  assert.equal(map.get("CA_1_A")?.series.id, "CA_1_A");
  assert.equal(map.get("CA_1_B")?.series.id, "CA_1_B");
});

test("CA3: load con 101 IDs hace 2 llamadas de 100 y 1", async () => {
  const ids101 = makeIds(101, "CA_1_BATCH_");
  const calls: string[][] = [];
  const cache = createSeriesCache((ids) => {
    calls.push([...ids]);
    return Promise.resolve(makeResponse(ids));
  });

  const map = await cache.load(ids101);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].length, 100);
  assert.equal(calls[1].length, 1);
  assert.equal(map.size, 101);
  assert.equal(map.get(ids101[100])?.series.id, ids101[100]);
});

test("CA3/CA6: respuesta sin una de las series pedidas rechaza con error que la nombra", async () => {
  const calls: string[][] = [];
  const cache = createSeriesCache((ids) => {
    calls.push([...ids]);
    if (calls.length === 1) {
      return Promise.resolve(makeResponse(["CA_1_OK"]));
    }
    return Promise.resolve(makeResponse(ids));
  });

  await assert.rejects(() => cache.load(["CA_1_OK", "CA_1_MISSING"]), /CA_1_MISSING/);

  const retry = await cache.load(["CA_1_OK", "CA_1_MISSING"]);
  assert.equal(calls.length, 2);
  assert.equal(retry.get("CA_1_MISSING")?.series.id, "CA_1_MISSING");
});

test("CA5: abrir dos veces a la vez un producto que no es alerta, con el lote en vuelo, añade 1 llamada de 1 ID", async () => {
  const alertIds = makeIds(62, "CA_1_ALERT_");
  const calls: string[][] = [];
  const batch = createDeferred<ForecastResponse>();
  const single = createDeferred<ForecastResponse>();
  const cache = createSeriesCache((ids) => {
    calls.push([...ids]);
    return ids.length === 1 ? single.promise : batch.promise;
  });

  const batchPromise = cache.load(alertIds);
  const first = cache.loadProduct("CA_1_NORMAL_1", alertIds);
  const second = cache.loadProduct("CA_1_NORMAL_1", alertIds);
  assert.deepStrictEqual(calls, [alertIds, ["CA_1_NORMAL_1"]]);

  // El producto suelto no espera al lote de alertas.
  single.resolve(makeResponse(["CA_1_NORMAL_1"]));
  assert.equal((await first).series.id, "CA_1_NORMAL_1");
  assert.equal((await second).series.id, "CA_1_NORMAL_1");

  batch.resolve(makeResponse(alertIds));
  assert.equal((await batchPromise).size, 62);
});

test("CA6/CA8: si falla el lote en vuelo, el panel que lo espera también falla y su reintento pide el lote", async () => {
  const alertIds = makeIds(62, "CA_1_ALERT_");
  const calls: string[][] = [];
  const failing = createDeferred<ForecastResponse>();
  const cache = createSeriesCache((ids) => {
    calls.push([...ids]);
    return calls.length === 1 ? failing.promise : Promise.resolve(makeResponse(ids));
  });

  const results = Promise.allSettled([
    cache.load(alertIds),
    cache.loadProduct(alertIds[3], alertIds),
  ]);
  failing.reject(new Error("API caída"));
  assert.deepStrictEqual(
    (await results).map((r) => r.status),
    ["rejected", "rejected"],
  );

  const retry = await cache.loadProduct(alertIds[3], alertIds);
  assert.equal(retry.series.id, alertIds[3]);
  assert.deepStrictEqual(calls, [alertIds, alertIds]);
});
