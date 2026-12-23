// Stub mínimo de lógica pura de la lista de productos (T2a - Entrega 1: rojo).

import type { ForecastSeriesItem, SeriesListItem } from "../types/api.ts";
import type { ApiStatus } from "./connection.ts";

export type ListFilter = "alerts" | "all";
export const PAGE_SIZE = 50;

export function filterProducts(
  _items: SeriesListItem[],
  _category: string,
  _term: string,
): SeriesListItem[] {
  return [];
}

export function sortAlerts(_items: SeriesListItem[]): SeriesListItem[] {
  return [];
}

export function paginate<T>(
  _items: T[],
  _page: number,
  _size: number = PAGE_SIZE,
): { rows: T[]; page: number; pageCount: number; from: number; to: number; total: number } {
  return { rows: [], page: 0, pageCount: 0, from: 0, to: 0, total: -1 };
}

export function forecastTotals(_series: ForecastSeriesItem): { mean: number; order: number } {
  return { mean: -1, order: -1 };
}

export type ListState = "waking" | "error" | "empty" | "ready";

export function listState(_status: ApiStatus, _items: SeriesListItem[] | null): ListState {
  return "" as ListState;
}
