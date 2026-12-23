// Tests de tokens de color, paridad con `@theme` en index.css y contraste WCAG (T1a: CA5, CA6).
// Compatible con Node 22 (`node --test --experimental-strip-types`): sin `enum` e imports con `.ts`.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { CATEGORY_COLORS, TOOLTIP_STYLE } from "./format.ts";
import { THEME, contrastRatio } from "./theme.ts";

const AQUI = dirname(fileURLToPath(import.meta.url));
const INDEX_CSS = join(AQUI, "../index.css");

const BACKGROUNDS = ["bg", "main", "surface", "raised"] as const;
const TEXT_TOKENS = ["ink", "muted", "indigo", "cyanText", "amber", "danger"] as const;
const GRAPHIC_TOKENS = ["control", "indigo", "cyan", "neutral"] as const;

function toKebabCase(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function parseCssThemeTokens(css: string): Record<string, string> {
  const blockMatch = css.match(/@theme\s*\{([\s\S]*?)\}/);
  assert.ok(blockMatch, "Falta el bloque @theme en index.css");
  const tokens: Record<string, string> = {};
  const tokenRegex = /--color-dc-([a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g;
  for (const match of blockMatch[1].matchAll(tokenRegex)) {
    tokens[match[1]] = match[2].toLowerCase();
  }
  return tokens;
}

// --- contrastRatio: valores conocidos, simetría, mayúsculas y negativo ---

test("contrastRatio calcula blanco/negro = 21", () => {
  const ratio = contrastRatio("#ffffff", "#000000");
  assert.ok(Math.abs(ratio - 21) <= 0.01, `esperado 21, obtenido ${ratio}`);
});

test("contrastRatio calcula blanco/#7c8cff ≈ 2,98", () => {
  const ratio = contrastRatio("#ffffff", "#7c8cff");
  assert.ok(Math.abs(ratio - 2.98) <= 0.01, `esperado 2,98 ± 0,01, obtenido ${ratio}`);
});

test("contrastRatio es simétrico", () => {
  const ab = contrastRatio(THEME.ink, THEME.surface);
  const ba = contrastRatio(THEME.surface, THEME.ink);
  assert.ok(ab > 0, "el contraste debe ser positivo");
  assert.equal(ab, ba);
});

test("contrastRatio no depende de mayúsculas o minúsculas", () => {
  const lower = contrastRatio("#ffffff", "#7c8cff");
  const upper = contrastRatio("#FFFFFF", "#7C8CFF");
  assert.ok(lower > 0, "el contraste debe ser positivo");
  assert.equal(lower, upper);
});

test("caso negativo: #2f3c50 sobre surface no llega a 3:1 (≈ 1,61)", () => {
  const ratio = contrastRatio("#2f3c50", THEME.surface);
  assert.ok(Math.abs(ratio - 1.61) <= 0.02, `esperado 1,61 ± 0,02, obtenido ${ratio}`);
  assert.ok(ratio < 3, `el borde decorativo #2f3c50 no debe alcanzar 3:1, obtenido ${ratio}`);
});

// --- CA5: paridad THEME ↔ @theme y ratios WCAG ---

test("CA5: THEME y @theme de index.css son idénticos en ambos sentidos", () => {
  const css = readFileSync(INDEX_CSS, "utf8");
  const cssTokens = parseCssThemeTokens(css);

  const expected: Record<string, string> = {};
  for (const [key, value] of Object.entries(THEME)) {
    expected[toKebabCase(key)] = value.toLowerCase();
  }

  assert.deepStrictEqual(cssTokens, expected);
});

test("CA5: todos los tokens de texto cumplen >= 4,5:1 sobre los 4 fondos", () => {
  for (const token of TEXT_TOKENS) {
    for (const bg of BACKGROUNDS) {
      const ratio = contrastRatio(THEME[token], THEME[bg]);
      assert.ok(
        ratio >= 4.5,
        `${token} (${THEME[token]}) sobre ${bg} (${THEME[bg]}) da ${ratio.toFixed(2)}:1 (< 4,5:1)`,
      );
    }
  }
});

test("CA5: texto blanco sobre accent cumple >= 4,5:1", () => {
  const ratio = contrastRatio("#ffffff", THEME.accent);
  assert.ok(
    ratio >= 4.5,
    `#ffffff sobre accent (${THEME.accent}) da ${ratio.toFixed(2)}:1 (< 4,5:1)`,
  );
});

test("CA5: control, indigo, cyan y neutral cumplen >= 3:1 sobre los 4 fondos", () => {
  for (const token of GRAPHIC_TOKENS) {
    for (const bg of BACKGROUNDS) {
      const ratio = contrastRatio(THEME[token], THEME[bg]);
      assert.ok(
        ratio >= 3,
        `${token} (${THEME[token]}) sobre ${bg} (${THEME[bg]}) da ${ratio.toFixed(2)}:1 (< 3:1)`,
      );
    }
  }
});

// --- CA6: ámbar solo en alertas reales y tooltip con tokens ---

test("CA6: CATEGORY_COLORS usa indigo, cyan y neutral (sin ámbar en HOBBIES)", () => {
  assert.equal(CATEGORY_COLORS.FOODS.toLowerCase(), THEME.indigo.toLowerCase());
  assert.equal(CATEGORY_COLORS.HOUSEHOLD.toLowerCase(), THEME.cyan.toLowerCase());
  assert.equal(CATEGORY_COLORS.HOBBIES.toLowerCase(), THEME.neutral.toLowerCase());
  assert.notEqual(CATEGORY_COLORS.HOBBIES.toLowerCase(), THEME.amber.toLowerCase());
});

test("CA6: TOOLTIP_STYLE usa los tokens de THEME", () => {
  const allowedBg = [THEME.surface.toLowerCase(), THEME.raised.toLowerCase()];
  const allowedBorder = [THEME.line.toLowerCase(), THEME.control.toLowerCase()];
  assert.ok(
    allowedBg.includes(TOOLTIP_STYLE.backgroundColor.toLowerCase()),
    `backgroundColor inesperado: ${TOOLTIP_STYLE.backgroundColor}`,
  );
  assert.ok(
    allowedBorder.includes(TOOLTIP_STYLE.borderColor.toLowerCase()),
    `borderColor inesperado: ${TOOLTIP_STYLE.borderColor}`,
  );
  assert.equal(TOOLTIP_STYLE.color.toLowerCase(), THEME.ink.toLowerCase());
});
