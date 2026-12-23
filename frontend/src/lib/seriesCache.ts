// Stub mínimo de caché en memoria y agrupación de lotes para /forecast (T2a - Entrega 1: rojo).

import type { ForecastResponse, ForecastSeriesItem } from "../types/api.ts";

export interface CachedSeries {
  series: ForecastSeriesItem;
  intervalLevel: number;
}

export const MAX_IDS_PER_REQUEST = 100;

export function chunkIds(_ids: string[], _size: number = MAX_IDS_PER_REQUEST): string[][] {
  return [];
}

const EMPTY_SERIES: ForecastSeriesItem = {
  id: "",
  item_id: "",
  cat_id: "",
  tau: 0,
  days_since_last_sale: null,
  warning: null,
  forecast: [],
  history: null,
};

export function createSeriesCache(_fetchForecast: (ids: string[]) => Promise<ForecastResponse>): {
  peek(id: string): CachedSeries | undefined;
  load(ids: string[]): Promise<Map<string, CachedSeries>>;
  loadProduct(id: string, alertIds: string[]): Promise<CachedSeries>;
} {
  return {
    peek: (_id: string) => undefined,
    load: (_ids: string[]) => Promise.resolve(new Map()),
    loadProduct: (_id: string, _alertIds: string[]) =>
      Promise.resolve({ series: EMPTY_SERIES, intervalLevel: 0 }),
  };
}
