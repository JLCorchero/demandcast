// Tests de formato numérico en español (T1b: CA12).
// Compatible con Node 22 (`node --test --experimental-strip-types`): sin `enum` e imports con `.ts`.

import assert from "node:assert/strict";
import { test } from "node:test";

import { formatEs, formatEuros, formatPct, fullDate } from "./format.ts";

test("CA12: formatEs agrupa miles también en números de 4 cifras", () => {
  assert.equal(formatEs(3049, 0), "3.049");
  assert.equal(formatEs(1234.5, 1), "1.234,5");
});

test("CA12: formatEs no añade separador de miles en números de 3 cifras", () => {
  assert.equal(formatEs(999, 0), "999");
});

test("CA12: formatEuros agrupa miles en números de 4 cifras", () => {
  assert.equal(formatEuros(3049), "3.049\u00a0€");
});

test("textos: menos tipográfico y espacio que no se parte antes de % y €", () => {
  assert.equal(formatEs(-0.0229, 4), "−0,0229");
  assert.equal(formatEuros(-1055), "−1.055\u00a0€");
  assert.equal(formatPct(30.7), "30,7\u00a0%");
});

test("textos: fullDate da la fecha en español y deja igual lo que no es una fecha ISO", () => {
  assert.equal(fullDate("2016-05-22"), "22/05/2016");
  assert.equal(fullDate("n/d"), "n/d");
});
