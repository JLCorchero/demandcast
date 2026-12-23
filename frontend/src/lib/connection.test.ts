// Tests de resolución de conexión, etiquetas de estado y secuencias anti-carrera (T1a: CA4).
// Compatible con Node 22 (`node --test --experimental-strip-types`): sin `enum` e imports con `.ts`.

import assert from "node:assert/strict";
import { test } from "node:test";

import { createSequence, resolveConnection, statusLabel } from "./connection.ts";
import type { Endpoint } from "./connection.ts";

function fulfilled(value: unknown = {}): PromiseFulfilledResult<unknown> {
  return { status: "fulfilled", value };
}

function rejected(reason: unknown = new Error("fallo de red")): PromiseRejectedResult {
  return { status: "rejected", reason };
}

function makeSettled(
  states: Record<Endpoint, PromiseSettledResult<unknown>>,
): Record<Endpoint, PromiseSettledResult<unknown>> {
  return states;
}

// --- resolveConnection ---

test("CA4: cuando los 3 endpoints responden, el estado es ready y el origen es api", () => {
  const settled = makeSettled({
    overview: fulfilled(),
    series: fulfilled(),
    summary: fulfilled(),
  });
  const resultFromFallback = resolveConnection(settled, "respaldo");
  assert.deepStrictEqual(resultFromFallback, {
    status: "ready",
    missing: [],
    summarySource: "api",
  });

  const resultFromApi = resolveConnection(settled, "api");
  assert.deepStrictEqual(resultFromApi, {
    status: "ready",
    missing: [],
    summarySource: "api",
  });
});

test("CA4: si falla solo overview, estado partial con missing=['overview'] y summarySource='api'", () => {
  const settled = makeSettled({
    overview: rejected(),
    series: fulfilled(),
    summary: fulfilled(),
  });
  assert.deepStrictEqual(resolveConnection(settled, "respaldo"), {
    status: "partial",
    missing: ["overview"],
    summarySource: "api",
  });
});

test("CA4: si falla solo series, estado partial con missing=['series'] y summarySource='api'", () => {
  const settled = makeSettled({
    overview: fulfilled(),
    series: rejected(),
    summary: fulfilled(),
  });
  assert.deepStrictEqual(resolveConnection(settled, "respaldo"), {
    status: "partial",
    missing: ["series"],
    summarySource: "api",
  });
});

test("CA4: si falla solo summary con origen previo respaldo, sigue en respaldo", () => {
  const settled = makeSettled({
    overview: fulfilled(),
    series: fulfilled(),
    summary: rejected(),
  });
  assert.deepStrictEqual(resolveConnection(settled, "respaldo"), {
    status: "partial",
    missing: ["summary"],
    summarySource: "respaldo",
  });
});

test("CA4: si falla solo summary con origen previo api, mantiene api", () => {
  const settled = makeSettled({
    overview: fulfilled(),
    series: fulfilled(),
    summary: rejected(),
  });
  assert.deepStrictEqual(resolveConnection(settled, "api"), {
    status: "partial",
    missing: ["summary"],
    summarySource: "api",
  });
});

test("CA4: si fallan los 3 endpoints, missing sigue el orden fijo overview, series, summary", () => {
  const reversed: Record<Endpoint, PromiseSettledResult<unknown>> = {
    summary: rejected(),
    series: rejected(),
    overview: rejected(),
  };
  assert.deepStrictEqual(resolveConnection(reversed, "respaldo"), {
    status: "partial",
    missing: ["overview", "series", "summary"],
    summarySource: "respaldo",
  });
});

// --- createSequence ---

test("CA4: createSequence invalida el token anterior al pedir uno nuevo", () => {
  const seq = createSequence();
  const first = seq.next();
  assert.equal(seq.isCurrent(first), true);

  const second = seq.next();
  assert.notEqual(second, first);
  assert.equal(seq.isCurrent(first), false);
  assert.equal(seq.isCurrent(second), true);
});

test("CA4: dos instancias de createSequence son independientes", () => {
  const seqA = createSequence();
  const seqB = createSequence();
  const tokenA = seqA.next();
  const tokenB1 = seqB.next();
  const tokenB2 = seqB.next();

  assert.equal(seqA.isCurrent(tokenA), true);
  assert.equal(seqB.isCurrent(tokenB1), false);
  assert.equal(seqB.isCurrent(tokenB2), true);
});

// --- statusLabel ---

test("CA4: statusLabel formatea los 4 estados esperados", () => {
  assert.equal(statusLabel("waking"), "Despertando…");
  assert.equal(statusLabel("partial"), "API parcial");
  assert.equal(statusLabel("error"), "Sin conexión");
  assert.equal(statusLabel("ready", "b7d1819"), "API vb7d1819");
});

test("CA4: statusLabel con ready sin versión devuelve 'API ok'", () => {
  assert.equal(statusLabel("ready"), "API ok");
  assert.equal(statusLabel("ready", ""), "API ok");
});

test("CA4: statusLabel recorta la versión a 7 caracteres", () => {
  assert.equal(statusLabel("ready", "b7d1819abcdef1234"), "API vb7d1819");
});
