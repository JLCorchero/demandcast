// Helpers puros de formato, ordenación TreeSHAP y escala en multiplicadores (T2b).
// Compatible con Node 22 (`node --test --experimental-strip-types`): sin `enum` e imports con `.ts`.

import type { ExplainResponse } from "../types/api.ts";
import { featureLabel, formatEs } from "./format.ts";

export const LN2 = Math.LN2;

const WEEKDAYS_ES = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] as const;
const MONTHS_ES = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
] as const;

export interface ShapRow {
  feature: string;
  label: string;
  phi: number;
  factor: number;
}

export interface ShapView {
  rows: ShapRow[];
  total: number;
}

export interface FactorScale {
  domain: [number, number];
  ticks: { phi: number; label: string }[];
}

export function formatUnits(value: number): string {
  if (value > 0 && value < 0.05) return "< 0,1 uds";
  return `${formatEs(value, 1)} uds`;
}

export function formatFactor(factor: number): string {
  if (factor > 0 && factor < 0.005) return "< ×0,01";
  return `×${formatEs(factor, 2)}`;
}

/** Formatea una fecha YYYY-MM-DD en UTC como «23 may». */
export function formatDayShort(date: string): string {
  const parts = date.split("-");
  if (parts.length !== 3) return date;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return date;
  const utc = new Date(Date.UTC(year, month - 1, day));
  return `${utc.getUTCDate()} ${MONTHS_ES[utc.getUTCMonth()]}`;
}

export function formatDayOption(date: string, value: number): string {
  const parts = date.split("-");
  if (parts.length !== 3) return `${date} · ${formatUnits(value)}`;
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const day = Number(parts[2]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const weekday = WEEKDAYS_ES[utc.getUTCDay()];
  const monthLabel = MONTHS_ES[utc.getUTCMonth()];
  return `${weekday} ${utc.getUTCDate()} ${monthLabel} · ${formatUnits(value)}`;
}

function sortAndLimitShap(rows: ShapRow[], limit: number): ShapView {
  const total = rows.length;
  const sorted = [...rows].sort((a, b) => {
    const diff = Math.abs(b.phi) - Math.abs(a.phi);
    if (diff !== 0) return diff;
    return a.feature.localeCompare(b.feature);
  });
  return {
    rows: sorted.slice(0, Math.max(0, limit)),
    total,
  };
}

export function summaryView(explanation: ExplainResponse, limit = 10): ShapView {
  const rows: ShapRow[] = explanation.summary.map((item) => ({
    feature: item.feature,
    label: featureLabel(item.feature),
    phi: item.mean_shap,
    factor: item.factor,
  }));
  return sortAndLimitShap(rows, limit);
}

export function dailyView(
  explanation: ExplainResponse,
  dayIndex: number,
  limit = 10,
): ShapView {
  if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex >= explanation.daily.length) {
    return { rows: [], total: 0 };
  }
  const dayRow = explanation.daily[dayIndex];
  const rows: ShapRow[] = [];
  for (const [key, value] of Object.entries(dayRow)) {
    if (!key.startsWith("phi_")) continue;
    const feature = key.slice(4);
    const phi = Number(value);
    rows.push({
      feature,
      label: featureLabel(feature),
      phi,
      factor: Math.exp(phi),
    });
  }
  return sortAndLimitShap(rows, limit);
}

function formatPowerOfTwo(exp: number): string {
  const value = Math.pow(2, exp);
  if (exp >= 0) return `×${value}`;
  // Evita notación científica y ceros finales en potencias negativas (0,5 · 0,25 · 0,125 · 0,0625).
  const fixed = value.toFixed(Math.min(12, Math.abs(exp))).replace(/0+$/, "").replace(/\.$/, "");
  return `×${fixed.replace(".", ",")}`;
}

export function factorScale(phis: number[], maxTicks = 7): FactorScale {
  const finite = phis.filter((v) => Number.isFinite(v));
  const minRaw = finite.length > 0 ? Math.min(-LN2, ...finite) : -LN2;
  const maxRaw = finite.length > 0 ? Math.max(LN2, ...finite) : LN2;
  const span = Math.max(maxRaw - minRaw, 2 * LN2);
  const pad = span * 0.05;
  const domain: [number, number] = [minRaw - pad, maxRaw + pad];

  const safeMaxTicks = Math.max(1, Math.trunc(maxTicks));
  const minExp = Math.ceil(domain[0] / LN2 - 1e-12);
  const maxExp = Math.floor(domain[1] / LN2 + 1e-12);

  let step = 1;
  let exponents: number[] = [];
  for (;;) {
    exponents = [];
    const startK = Math.ceil(minExp / step);
    const endK = Math.floor(maxExp / step);
    for (let k = startK; k <= endK; k += 1) {
      const exp = k * step;
      const phi = exp === 0 ? 0 : exp * LN2;
      if (phi >= domain[0] && phi <= domain[1]) {
        exponents.push(exp);
      }
    }
    if (exponents.length <= safeMaxTicks || step >= 1024) break;
    step *= 2;
  }

  return {
    domain,
    ticks: exponents.map((exp) => ({
      phi: exp === 0 ? 0 : exp * LN2,
      label: formatPowerOfTwo(exp),
    })),
  };
}
