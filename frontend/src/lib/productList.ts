// Lógica pura de filtrado, ordenación, paginación, totales y estado de la lista de productos (T2a).

import type { ForecastSeriesItem, SeriesListItem } from "../types/api.ts";
import type { ApiStatus } from "./connection.ts";

export type ListFilter = "alerts" | "all";
export const PAGE_SIZE = 50;

export function filterProducts(
  items: SeriesListItem[],
  category: string,
  term: string,
): SeriesListItem[] {
  const normalized = term.trim().toUpperCase();
  return items.filter((item) => {
    if (category !== "ALL" && item.cat_id !== category) return false;
    if (normalized && !item.item_id.toUpperCase().includes(normalized)) return false;
    return true;
  });
}

export function sortAlerts(items: SeriesListItem[]): SeriesListItem[] {
  return [...items].sort((a, b) => {
    const aDays = a.days_since_last_sale;
    const bDays = b.days_since_last_sale;
    if (aDays === null && bDays === null) {
      return a.item_id.localeCompare(b.item_id);
    }
    if (aDays === null) return 1;
    if (bDays === null) return -1;
    if (bDays !== aDays) return bDays - aDays;
    return a.item_id.localeCompare(b.item_id);
  });
}

export function paginate<T>(
  items: T[],
  page: number,
  size: number = PAGE_SIZE,
): { rows: T[]; page: number; pageCount: number; from: number; to: number; total: number } {
  const total = items.length;
  const pageSize = Math.max(1, Math.trunc(size));
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Number.isFinite(page) ? Math.trunc(page) : 1;
  const clampedPage = Math.min(pageCount, Math.max(1, safePage));

  if (total === 0) {
    return { rows: [], page: 1, pageCount: 1, from: 0, to: 0, total: 0 };
  }

  const start = (clampedPage - 1) * pageSize;
  const rows = items.slice(start, start + pageSize);
  return {
    rows,
    page: clampedPage,
    pageCount,
    from: start + 1,
    to: start + rows.length,
    total,
  };
}

export function forecastTotals(series: ForecastSeriesItem): { mean: number; order: number } {
  let mean = 0;
  let order = 0;
  for (const point of series.forecast) {
    mean += point.mean;
    order += point.order_qty;
  }
  return { mean, order };
}

/** Escala vertical máxima de la minigráfica (al menos 1 ud/día para no exagerar previsiones casi nulas). */
export function sparklineMax(series: ForecastSeriesItem): number {
  let maxVal = 0;
  for (const h of series.history ?? []) {
    if (h.sales > maxVal) maxVal = h.sales;
  }
  for (const f of series.forecast) {
    if (f.mean > maxVal) maxVal = f.mean;
  }
  return Math.max(1, maxVal);
}

/**
 * Calcula un eje Y con tope >= max (mínimo 1) y marcas equidistantes en pasos 1, 2 o 5 × 10^n.
 * Evita residuos de coma flotante en las marcas y nunca devuelve más de maxTicks.
 */
export function niceAxis(max: number, maxTicks = 5): { max: number; ticks: number[] } {
  const safeMax = Number.isFinite(max) ? Math.max(1, max) : 1;
  const safeMaxTicks = Math.max(2, Math.trunc(maxTicks));
  const maxIntervals = safeMaxTicks - 1;
  const roughStep = safeMax / maxIntervals;
  const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));

  const candidates = [1, 2, 5, 10].map((mult) => mult * magnitude);
  let step = candidates[candidates.length - 1];
  for (const candidate of candidates) {
    if (Math.ceil(safeMax / candidate - 1e-12) <= maxIntervals) {
      step = candidate;
      break;
    }
  }

  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-12));
  const clean = (value: number): number =>
    decimals === 0 ? Math.round(value) : Number(value.toFixed(decimals));

  const cleanStep = clean(step);
  const intervals = Math.max(1, Math.ceil(safeMax / cleanStep - 1e-12));
  const ticks = Array.from({ length: intervals + 1 }, (_, i) => clean(i * cleanStep));
  return { max: ticks[ticks.length - 1], ticks };
}

export type ListState = "waking" | "error" | "empty" | "ready";

export function listState(status: ApiStatus, items: SeriesListItem[] | null): ListState {
  if (items !== null) {
    return items.length === 0 ? "empty" : "ready";
  }
  return status === "waking" ? "waking" : "error";
}

/** Más vendido de CA_1 en todo el histórico (d_1..d_1941, datos cerrados). */
const TOP_SELLER_ID = "FOODS_3_090";

/** Etiqueta de un acceso rápido; los días sin ventas salen siempre de las alertas de la API. */
export function featuredLabel(itemId: string, alerts: SeriesListItem[] | null): string {
  if (itemId === TOP_SELLER_ID) return `${itemId} (el más vendido)`;
  const days = alerts?.find((item) => item.item_id === itemId)?.days_since_last_sale;
  return typeof days === "number" ? `${itemId} (${days} días sin ventas)` : itemId;
}
