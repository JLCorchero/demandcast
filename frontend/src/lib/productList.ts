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

export type ListState = "waking" | "error" | "empty" | "ready";

export function listState(status: ApiStatus, items: SeriesListItem[] | null): ListState {
  if (items !== null) {
    return items.length === 0 ? "empty" : "ready";
  }
  return status === "waking" ? "waking" : "error";
}
