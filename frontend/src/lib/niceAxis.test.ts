// Tests de niceAxis: marcas redondas, equidistantes y sin residuos de coma flotante (T2b).
// Compatible con Node 22 (`node --test --experimental-strip-types`): sin `enum` e imports con `.ts`.

import assert from "node:assert/strict";
import { test } from "node:test";

import { niceAxis } from "./productList.ts";

function makeRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function isOneTwoFiveStep(step: number): boolean {
  if (step <= 0 || !Number.isFinite(step)) return false;
  const exp = Math.floor(Math.log10(step) + 1e-12);
  const norm = step / Math.pow(10, exp);
  return (
    Math.abs(norm - 1) < 1e-9 ||
    Math.abs(norm - 2) < 1e-9 ||
    Math.abs(norm - 5) < 1e-9
  );
}

test("niceAxis devuelve mínimo [0, 0.5, 1] para 0, 0.03 y 1", () => {
  for (const value of [0, 0.03, 1]) {
    const axis = niceAxis(value);
    assert.deepStrictEqual(axis, { max: 1, ticks: [0, 0.5, 1] });
  }
});

test("niceAxis usa pasos 1, 2 o 5 × 10^n para 21 y 104", () => {
  const axis21 = niceAxis(21);
  assert.deepStrictEqual(axis21, { max: 30, ticks: [0, 10, 20, 30] });

  const axis104 = niceAxis(104);
  assert.deepStrictEqual(axis104, { max: 150, ticks: [0, 50, 100, 150] });
});

test("niceAxis: propiedad con semilla fija (equidistantes, tope >= max, <= maxTicks)", () => {
  const rng = makeRng(20261223);

  for (let i = 0; i < 60; i += 1) {
    const rawMax = i < 10 ? rng() : rng() * Math.pow(10, rng() * 4);
    const maxTicks = 2 + Math.floor(rng() * 7);
    const axis = niceAxis(rawMax, maxTicks);

    assert.ok(axis.max >= Math.max(1, rawMax), `Tope ${axis.max} < ${Math.max(1, rawMax)}`);
    assert.equal(axis.ticks[0], 0);
    assert.equal(axis.ticks[axis.ticks.length - 1], axis.max);
    assert.ok(axis.ticks.length >= 2);
    assert.ok(
      axis.ticks.length <= maxTicks,
      `Demasiadas marcas (${axis.ticks.length} > ${maxTicks})`,
    );

    const step = axis.ticks[1] - axis.ticks[0];
    assert.ok(isOneTwoFiveStep(step), `Paso no válido: ${step}`);

    for (let j = 1; j < axis.ticks.length; j += 1) {
      const diff = axis.ticks[j] - axis.ticks[j - 1];
      assert.ok(
        Math.abs(diff - step) < 1e-9,
        `Marcas no equidistantes en ${axis.ticks.join(", ")}`,
      );
      assert.equal(
        String(axis.ticks[j]).includes("000000"),
        false,
        `Posible error de coma flotante en ${axis.ticks[j]}`,
      );
    }
  }
});
