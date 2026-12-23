// Stubs mínimos de shapView (Entrega 1 · Rojo, ticket T2b).
// Las funciones devuelven valores válidos por tipo para fallar por aserción, nunca por import ni excepción.

import type { ExplainResponse } from "../types/api.ts";

export const LN2 = Math.LN2;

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

export function formatUnits(_value: number): string {
  return "";
}

export function formatDayOption(_date: string, _value: number): string {
  return "";
}

export function formatFactor(_factor: number): string {
  return "";
}

export function summaryView(_explanation: ExplainResponse, _limit = 10): ShapView {
  return { rows: [], total: 0 };
}

export function dailyView(
  _explanation: ExplainResponse,
  _dayIndex: number,
  _limit = 10,
): ShapView {
  return { rows: [], total: 0 };
}

export function factorScale(_phis: number[], _maxTicks = 7): FactorScale {
  return { domain: [0, 0], ticks: [] };
}
