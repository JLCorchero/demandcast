// Caché en memoria por serie y agrupación en lotes para /forecast (T2a).

import type { ForecastResponse, ForecastSeriesItem } from "../types/api.ts";

export interface CachedSeries {
  series: ForecastSeriesItem;
  intervalLevel: number;
}

export const MAX_IDS_PER_REQUEST = 100;

export function chunkIds(ids: string[], size: number = MAX_IDS_PER_REQUEST): string[][] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    unique.push(id);
  }
  if (unique.length === 0) return [];
  const chunkSize = Math.max(1, Math.trunc(size));
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += chunkSize) {
    chunks.push(unique.slice(i, i + chunkSize));
  }
  return chunks;
}

export function createSeriesCache(fetchForecast: (ids: string[]) => Promise<ForecastResponse>): {
  peek(id: string): CachedSeries | undefined;
  load(ids: string[]): Promise<Map<string, CachedSeries>>;
  loadProduct(id: string, alertIds: string[]): Promise<CachedSeries>;
} {
  const cache = new Map<string, CachedSeries>();
  const inFlight = new Map<string, Promise<CachedSeries>>();

  const load = async (ids: string[]): Promise<Map<string, CachedSeries>> => {
    const uniqueIds: string[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) continue;
      seen.add(id);
      uniqueIds.push(id);
    }

    const missing: string[] = [];
    const pendingPromises = new Map<string, Promise<CachedSeries>>();

    for (const id of uniqueIds) {
      const cached = cache.get(id);
      if (cached) {
        pendingPromises.set(id, Promise.resolve(cached));
        continue;
      }
      const existing = inFlight.get(id);
      if (existing) {
        pendingPromises.set(id, existing);
        continue;
      }
      missing.push(id);
    }

    if (missing.length > 0) {
      const chunks = chunkIds(missing, MAX_IDS_PER_REQUEST);
      for (const chunk of chunks) {
        const chunkPromise = (async (): Promise<Map<string, CachedSeries>> => {
          const response = await fetchForecast(chunk);
          const byId = new Map<string, ForecastSeriesItem>();
          for (const item of response.series) {
            byId.set(item.id, item);
          }

          const absent = chunk.filter((id) => !byId.has(id));
          if (absent.length > 0) {
            throw new Error(
              `La respuesta de /forecast no incluye las series pedidas: ${absent.join(", ")}.`,
            );
          }

          const chunkResult = new Map<string, CachedSeries>();
          for (const id of chunk) {
            const entry: CachedSeries = {
              series: byId.get(id)!,
              intervalLevel: response.interval_level,
            };
            cache.set(id, entry);
            chunkResult.set(id, entry);
          }
          return chunkResult;
        })();

        // Limpia las entradas en vuelo al resolverse o fallar para permitir reintentos.
        const perIdPromises = new Map<string, Promise<CachedSeries>>();
        const settledCleanup = chunkPromise.finally(() => {
          for (const id of chunk) {
            if (inFlight.get(id) === perIdPromises.get(id)) {
              inFlight.delete(id);
            }
          }
        });
        // Evita advertencias de rechazo no capturado si nadie espera una entrada concreta.
        settledCleanup.catch(() => {});

        for (const id of chunk) {
          const itemPromise = settledCleanup.then((chunkMap) => chunkMap.get(id)!);
          perIdPromises.set(id, itemPromise);
          inFlight.set(id, itemPromise);
          pendingPromises.set(id, itemPromise);
        }
      }
    }

    const result = new Map<string, CachedSeries>();
    const entries = await Promise.all(
      uniqueIds.map(async (id) => [id, await pendingPromises.get(id)!] as const),
    );
    for (const [id, entry] of entries) {
      result.set(id, entry);
    }
    return result;
  };

  const loadProduct = async (id: string, alertIds: string[]): Promise<CachedSeries> => {
    const cached = cache.get(id);
    if (cached) return cached;

    const existing = inFlight.get(id);
    if (existing) return existing;

    const idsToLoad = alertIds.includes(id) ? alertIds : [id];
    const loaded = await load(idsToLoad);
    const entry = loaded.get(id);
    if (!entry) {
      throw new Error(`La respuesta de /forecast no incluye la serie pedida: ${id}.`);
    }
    return entry;
  };

  return {
    peek: (id: string) => cache.get(id),
    load,
    loadProduct,
  };
}
