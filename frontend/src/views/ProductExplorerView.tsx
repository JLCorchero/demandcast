import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import { MiniSparkline, ProductPanel } from "../components/ProductPanel";
import { api } from "../lib/api";
import { createSequence } from "../lib/connection";
import type { ApiStatus } from "../lib/connection";
import {
  CATEGORY_COLORS,
  formatDaysSinceLastSale,
  formatEs,
} from "../lib/format";
import {
  featuredLabel,
  PAGE_SIZE,
  filterProducts,
  forecastTotals,
  listState,
  paginate,
  sortAlerts,
} from "../lib/productList";
import type { ListFilter } from "../lib/productList";
import type { CachedSeries } from "../lib/seriesCache";
import { formatUnits } from "../lib/shapView";
import { THEME } from "../lib/theme";
import type {
  ExplainResponse,
  OverviewResponse,
  SeriesListItem,
} from "../types/api";
import { FEATURED_IDS, ProductDetail } from "./ProductDetail";

export interface JumpRequest {
  id: string;
  seq: number;
}

type FocusOrigin =
  | { kind: "row"; id: string }
  | { kind: "quick"; itemId: string }
  | null;

interface ProductExplorerViewProps {
  overview: OverviewResponse | null;
  seriesList: SeriesListItem[] | null;
  apiStatus: ApiStatus;
  elapsedSeconds: number;
  jumpRequest: JumpRequest | null;
  onConsumeJump: (seq: number) => void;
  onRetry: () => void;
}

export function ProductExplorerView({
  overview,
  seriesList,
  apiStatus,
  elapsedSeconds,
  jumpRequest,
  onConsumeJump,
  onRetry,
}: ProductExplorerViewProps) {
  const [filter, setFilter] = useState<ListFilter>("alerts");
  const [category, setCategory] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState<number>(1);

  const [panelItem, setPanelItem] = useState<SeriesListItem | null>(null);
  const [detailTarget, setDetailTarget] = useState<{ id: string; itemId: string } | null>(null);

  // Lote de alertas (CA3)
  const [alertForecasts, setAlertForecasts] = useState<Map<string, CachedSeries>>(
    () => new Map(),
  );
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);

  // Estado del panel lateral (independiente para /forecast y /explain)
  const [panelForecast, setPanelForecast] = useState<CachedSeries | null>(null);
  const [panelForecastLoading, setPanelForecastLoading] = useState(false);
  const [panelForecastError, setPanelForecastError] = useState<string | null>(null);

  const [panelExplain, setPanelExplain] = useState<ExplainResponse | null>(null);
  const [panelExplainLoading, setPanelExplainLoading] = useState(false);
  const [panelExplainError, setPanelExplainError] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const rowButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const quickSkuButtonRefs = useRef(new Map<string, HTMLButtonElement>());
  const lastOpenerIdRef = useRef<string | null>(null);
  const detailOriginRef = useRef<FocusOrigin>(null);
  const pendingFocusRestoreRef = useRef<FocusOrigin>(null);
  const lastHandledJumpSeqRef = useRef<number | null>(null);
  const pendingScrollIdRef = useRef<string | null>(null);
  const panelItemIdRef = useRef<string | null>(null);

  useEffect(() => {
    panelItemIdRef.current = panelItem?.id ?? null;
  }, [panelItem]);

  const listRef = useRef<HTMLElement>(null);
  const batchSeqRef = useRef(createSequence());
  const panelForecastSeqRef = useRef(createSequence());
  const panelExplainSeqRef = useRef(createSequence());

  const apiReady = apiStatus === "ready" || apiStatus === "partial";

  const alertsSorted = useMemo(
    () => (overview ? sortAlerts(overview.warnings) : null),
    [overview],
  );
  const alertIds = useMemo(
    () => (alertsSorted ? alertsSorted.map((item) => item.id) : []),
    [alertsSorted],
  );
  const alertIdsKey = alertIds.join(",");

  const activeItems = filter === "alerts" ? alertsSorted : seriesList;
  const currentListState = listState(apiStatus, activeItems);

  const filteredItems = useMemo(
    () => (activeItems ? filterProducts(activeItems, category, search) : []),
    [activeItems, category, search],
  );

  const paginatedAll = useMemo(
    () => paginate(filteredItems, page, PAGE_SIZE),
    [filteredItems, page],
  );

  const visibleRows = filter === "alerts" ? filteredItems : paginatedAll.rows;

  // Sincroniza las filas de alertas y el panel abierto cuando la caché completa el conjunto.
  const syncCachedAlerts = useCallback((ids: string[]) => {
    const synced = new Map<string, CachedSeries>();
    let allCached = ids.length > 0;
    for (const aid of ids) {
      const hit = api.peekForecast(aid);
      if (hit) {
        synced.set(aid, hit);
      } else {
        allCached = false;
      }
    }
    if (synced.size > 0) {
      setAlertForecasts(synced);
    }
    if (allCached) {
      batchSeqRef.current.next();
      setBatchLoading(false);
      setBatchError(null);
    }
    return { synced, allCached };
  }, []);

  // Carga única del lote de las 62 alertas al abrir Alertas (CA3).
  const loadAlertBatch = useCallback(async () => {
    const currentAlertIds = alertIdsKey ? alertIdsKey.split(",") : [];
    if (!apiReady || currentAlertIds.length === 0) return;

    const { synced: cachedMap, allCached } = syncCachedAlerts(currentAlertIds);
    if (allCached) {
      const openId = panelItemIdRef.current;
      if (openId && cachedMap.has(openId)) {
        panelForecastSeqRef.current.next();
        setPanelForecast(cachedMap.get(openId)!);
        setPanelForecastLoading(false);
        setPanelForecastError(null);
      }
      return;
    }

    const token = batchSeqRef.current.next();
    setBatchLoading(true);
    setBatchError(null);
    try {
      const map = await api.loadForecasts(currentAlertIds);
      if (!batchSeqRef.current.isCurrent(token)) return;
      setAlertForecasts(new Map(map));
      setBatchError(null);
      // Si hay un panel abierto de una alerta, se recupera también al instante.
      const openId = panelItemIdRef.current;
      if (openId && map.has(openId)) {
        panelForecastSeqRef.current.next();
        setPanelForecast(map.get(openId)!);
        setPanelForecastLoading(false);
        setPanelForecastError(null);
      }
    } catch {
      if (!batchSeqRef.current.isCurrent(token)) return;
      setBatchError("No se pudo cargar la previsión.");
    } finally {
      if (batchSeqRef.current.isCurrent(token)) {
        setBatchLoading(false);
      }
    }
  }, [apiReady, alertIdsKey, syncCachedAlerts]);

  useEffect(() => {
    if (filter !== "alerts" || detailTarget !== null) return;
    void loadAlertBatch();
  }, [filter, detailTarget, loadAlertBatch]);

  // Carga independiente de previsión y explicación para el panel lateral (CA4, CA5, CA6).
  const fetchPanelForecast = useCallback(
    async (id: string) => {
      const currentAlertIds = alertIdsKey ? alertIdsKey.split(",") : [];
      const token = panelForecastSeqRef.current.next();
      const cached = api.peekForecast(id);
      if (cached) {
        setPanelForecast(cached);
        setPanelForecastLoading(false);
        setPanelForecastError(null);
        if (currentAlertIds.includes(id)) {
          syncCachedAlerts(currentAlertIds);
        }
        return;
      }

      setPanelForecast(null);
      setPanelForecastLoading(true);
      setPanelForecastError(null);
      try {
        const res = await api.loadProductForecast(id, currentAlertIds);
        if (!panelForecastSeqRef.current.isCurrent(token)) return;
        setPanelForecast(res);
        setPanelForecastError(null);
        // Si es una alerta, la petición habrá completado las 62: rellena la tabla y quita el aviso.
        if (currentAlertIds.includes(id)) {
          syncCachedAlerts(currentAlertIds);
        }
      } catch {
        if (!panelForecastSeqRef.current.isCurrent(token)) return;
        setPanelForecastError("No se pudo cargar la previsión.");
      } finally {
        if (panelForecastSeqRef.current.isCurrent(token)) {
          setPanelForecastLoading(false);
        }
      }
    },
    [alertIdsKey, syncCachedAlerts],
  );

  const fetchPanelExplain = useCallback(async (id: string) => {
    const token = panelExplainSeqRef.current.next();
    setPanelExplain(null);
    setPanelExplainLoading(true);
    setPanelExplainError(null);
    try {
      const res = await api.explain(id);
      if (!panelExplainSeqRef.current.isCurrent(token)) return;
      setPanelExplain(res);
    } catch {
      if (!panelExplainSeqRef.current.isCurrent(token)) return;
      setPanelExplainError("No se pudo cargar la explicación.");
    } finally {
      if (panelExplainSeqRef.current.isCurrent(token)) {
        setPanelExplainLoading(false);
      }
    }
  }, []);

  const openPanelFor = useCallback(
    (item: SeriesListItem) => {
      lastOpenerIdRef.current = item.id;
      setPanelItem(item);
      void fetchPanelForecast(item.id);
      void fetchPanelExplain(item.id);
    },
    [fetchPanelForecast, fetchPanelExplain],
  );

  const restoreFocusTo = useCallback((origin: FocusOrigin, scrollRowIntoView = false) => {
    if (origin?.kind === "quick") {
      const quickBtn = quickSkuButtonRefs.current.get(origin.itemId);
      if (quickBtn && quickBtn.isConnected) {
        quickBtn.focus();
        return;
      }
    } else if (origin?.kind === "row") {
      const targetBtn = rowButtonRefs.current.get(origin.id);
      if (targetBtn && targetBtn.isConnected) {
        if (scrollRowIntoView) {
          targetBtn.scrollIntoView({ block: "center", behavior: "auto" });
        }
        targetBtn.focus();
        return;
      }
    }
    searchInputRef.current?.focus();
  }, []);

  const handleClosePanel = useCallback(() => {
    const returnId = lastOpenerIdRef.current;
    setPanelItem(null);
    setPanelForecast(null);
    setPanelForecastError(null);
    setPanelExplain(null);
    setPanelExplainError(null);
    // Invalida respuestas en vuelo al cerrar.
    panelForecastSeqRef.current.next();
    panelExplainSeqRef.current.next();
    window.requestAnimationFrame(() =>
      restoreFocusTo(returnId ? { kind: "row", id: returnId } : null, true),
    );
  }, [restoreFocusTo]);

  // Salto desde una alerta del Resumen (CA8): fuerza Alertas, limpia filtros, abre el panel y se consume una vez.
  useEffect(() => {
    if (!jumpRequest) return;
    if (lastHandledJumpSeqRef.current === jumpRequest.seq) return;
    if (!alertsSorted) return;

    const match = alertsSorted.find(
      (item) => item.id === jumpRequest.id || item.item_id === jumpRequest.id,
    );
    if (!match) {
      lastHandledJumpSeqRef.current = jumpRequest.seq;
      onConsumeJump(jumpRequest.seq);
      return;
    }

    lastHandledJumpSeqRef.current = jumpRequest.seq;
    onConsumeJump(jumpRequest.seq);
    setDetailTarget(null);
    setFilter("alerts");
    setCategory("ALL");
    setSearch("");
    setPage(1);
    pendingScrollIdRef.current = match.id;
    openPanelFor(match);
  }, [jumpRequest, alertsSorted, openPanelFor, onConsumeJump]);

  // Desplaza la fila del salto a la vista en escritorio amplio (>= 1280 px), donde tabla y panel se ven a la vez.
  useEffect(() => {
    const scrollId = pendingScrollIdRef.current;
    if (!scrollId || detailTarget !== null || filter !== "alerts") return;
    const btn = rowButtonRefs.current.get(scrollId);
    if (btn) {
      if (!window.matchMedia("(max-width: 1279px)").matches) {
        btn.scrollIntoView({ block: "center", behavior: "auto" });
      }
      pendingScrollIdRef.current = null;
    }
  }, [visibleRows, detailTarget, filter, panelItem]);

  // Devuelve el foco tras volver desde ProductDetail (CA7).
  useEffect(() => {
    if (detailTarget !== null || !pendingFocusRestoreRef.current) return;
    const origin = pendingFocusRestoreRef.current;
    pendingFocusRestoreRef.current = null;
    window.requestAnimationFrame(() => restoreFocusTo(origin, origin?.kind === "row"));
  }, [detailTarget, restoreFocusTo]);

  const resolveFullId = useCallback(
    (itemId: string): string => {
      const fromAll = seriesList?.find((s) => s.item_id === itemId || s.id === itemId);
      if (fromAll) return fromAll.id;
      const fromAlerts = alertsSorted?.find((s) => s.item_id === itemId || s.id === itemId);
      if (fromAlerts) return fromAlerts.id;
      return itemId.endsWith("_CA_1_evaluation") ? itemId : `${itemId}_CA_1_evaluation`;
    },
    [seriesList, alertsSorted],
  );

  const handleOpenQuickSkuFromList = (itemId: string) => {
    detailOriginRef.current = { kind: "quick", itemId };
    const fullId = resolveFullId(itemId);
    setDetailTarget({ id: fullId, itemId });
  };

  const handleSelectQuickSkuInDetail = (itemId: string) => {
    const fullId = resolveFullId(itemId);
    setDetailTarget({ id: fullId, itemId });
  };

  const handleBackFromDetail = () => {
    pendingFocusRestoreRef.current = detailOriginRef.current;
    setDetailTarget(null);
  };

  const handleFilterChange = (next: ListFilter) => {
    setFilter(next);
    setPage(1);
  };

  const handleCategoryChange = (next: string) => {
    setCategory(next);
    setPage(1);
  };

  const handleSearchChange = (next: string) => {
    setSearch(next);
    setPage(1);
  };

  if (detailTarget) {
    return (
      <ProductDetail
        productId={detailTarget.id}
        itemLabel={detailTarget.itemId}
        alertIds={alertIds}
        alerts={alertsSorted}
        apiReady={apiReady}
        apiDown={apiStatus === "error"}
        onSelectQuickSku={handleSelectQuickSkuInDetail}
        onBack={handleBackFromDetail}
      />
    );
  }

  const alertsLabel =
    overview !== null ? `Alertas (${formatEs(overview.n_warnings, 0)})` : "Alertas";
  const allLabel =
    seriesList !== null
      ? `Todos los productos (${formatEs(seriesList.length, 0)})`
      : "Todos los productos";

  return (
    <div className="space-y-4">
      {/* Cabecera */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-[-0.02em] text-dc-ink">
            Productos
          </h1>
          <p className="mt-0.5 text-sm text-dc-muted">
            Revisa las alertas o busca cualquier producto para ver su previsión y qué la explica.
          </p>
        </div>

        {/* Accesos rápidos (CA7): abren directamente el detalle */}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Accesos rápidos a detalle">
          {FEATURED_IDS.map((id) => (
            <button
              key={id}
              ref={(el) => {
                if (el) {
                  quickSkuButtonRefs.current.set(id, el);
                } else {
                  quickSkuButtonRefs.current.delete(id);
                }
              }}
              type="button"
              onClick={() => handleOpenQuickSkuFromList(id)}
              className="min-h-8 rounded-lg border border-dc-control bg-dc-surface px-2.5 py-1 text-xs font-medium text-dc-ink transition hover:bg-dc-raised"
            >
              {featuredLabel(id, alertsSorted)}
            </button>
          ))}
        </div>
      </div>

      {/* Conmutador de filtro + buscador + categoría */}
      <div className="flex flex-col gap-3 rounded-xl border border-dc-line bg-dc-surface p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Filtrar productos"
          className="inline-flex w-full rounded-lg border border-dc-line bg-dc-bg p-0.5 sm:w-auto"
        >
          <button
            type="button"
            onClick={() => handleFilterChange("alerts")}
            aria-pressed={filter === "alerts"}
            className={`min-h-8 flex-1 rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition sm:flex-initial ${
              filter === "alerts"
                ? "bg-dc-accent text-white"
                : "text-dc-muted hover:text-dc-ink"
            }`}
          >
            {alertsLabel}
          </button>
          <button
            type="button"
            onClick={() => handleFilterChange("all")}
            aria-pressed={filter === "all"}
            className={`min-h-8 flex-1 rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap transition sm:flex-initial ${
              filter === "all"
                ? "bg-dc-accent text-white"
                : "text-dc-muted hover:text-dc-ink"
            }`}
          >
            {allLabel}
          </button>
        </div>

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:justify-end">
          <div className="relative min-w-[160px] flex-1 sm:max-w-[260px]">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-dc-muted"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Buscar producto…"
              aria-label="Buscar producto"
              className="min-h-8 w-full rounded-lg border border-dc-control bg-dc-bg py-1 pr-2.5 pl-8 text-[13px] text-dc-ink placeholder:text-dc-muted"
            />
          </div>

          <select
            value={category}
            aria-label="Filtrar por categoría"
            onChange={(e) => handleCategoryChange(e.target.value)}
            className="min-h-8 w-full max-w-full rounded-lg border border-dc-control bg-dc-bg py-1 pr-7 pl-2.5 text-[13px] text-dc-ink sm:w-auto"
          >
            <option value="ALL">Todas las categorías</option>
            <option value="FOODS">FOODS</option>
            <option value="HOUSEHOLD">HOUSEHOLD</option>
            <option value="HOBBIES">HOBBIES</option>
          </select>
        </div>
      </div>

      {/* Estados globales sin datos (CA1): nunca tabla vacía sin explicación */}
      {currentListState === "waking" && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-dc-control bg-dc-surface px-4 py-12 text-center text-sm text-dc-muted">
          <Loader2 aria-hidden="true" className="mb-3 h-5 w-5 animate-spin text-dc-indigo" />
          <p className="font-medium text-dc-ink">
            Despertando la API para cargar {filter === "alerts" ? "las alertas" : "el catálogo"}…{" "}
            <span className="tabular-nums">({elapsedSeconds} s)</span>
          </p>
          <p className="mt-1 text-xs">
            El servidor puede tardar unos segundos tras un periodo inactivo.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-dc-accent px-3 py-1.5 text-xs font-medium text-white transition hover:brightness-110"
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
            Reintentar
          </button>
        </div>
      )}

      {currentListState === "error" && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-dc-danger/50 bg-dc-surface px-4 py-12 text-center text-sm text-dc-muted">
          <p className="font-medium text-dc-ink">
            {filter === "alerts"
              ? "No se pudieron cargar las alertas."
              : "No se pudo cargar el catálogo."}
          </p>
          <p className="mt-1 text-xs">
            {filter === "alerts"
              ? "Puedes reintentar o cambiar a «Todos los productos» si está disponible."
              : "Puedes reintentar o cambiar a «Alertas» si está disponible."}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-dc-accent px-3 py-1.5 text-xs font-medium text-white transition hover:brightness-110"
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
            Reintentar
          </button>
        </div>
      )}

      {currentListState === "empty" && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-dc-control bg-dc-surface px-4 py-12 text-center text-sm text-dc-muted">
          <p className="font-medium text-dc-ink">
            {filter === "alerts"
              ? "No hay productos con alerta."
              : "No hay productos que mostrar."}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-4 inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-dc-accent px-3 py-1.5 text-xs font-medium text-white transition hover:brightness-110"
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
            Reintentar
          </button>
        </div>
      )}

      {/* Aviso de fallo al cargar previsiones en Alertas (la tabla sigue visible con n/d) */}
      {currentListState === "ready" && filter === "alerts" && batchError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dc-danger/40 bg-dc-danger/10 px-4 py-2.5 text-xs text-dc-ink"
        >
          <span>{batchError} Se muestran nombre y días sin ventas.</span>
          <button
            type="button"
            onClick={() => {
              listRef.current?.focus({ preventScroll: true });
              void loadAlertBatch();
            }}
            className="inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-md border border-dc-control bg-dc-raised px-2.5 py-1 text-xs font-medium text-dc-ink transition hover:border-dc-indigo"
          >
            <RefreshCw aria-hidden="true" className="h-3 w-3" />
            Reintentar
          </button>
        </div>
      )}

      {/* Lista + panel lateral */}
      {currentListState === "ready" && (
        <div
          className={`grid grid-cols-1 gap-4 ${
            panelItem ? "xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start" : ""
          }`}
        >
          {/* Panel lateral no modal (por debajo de 1280 px va encima de la tabla; desde 1280 px a la derecha) */}
          {panelItem && (
            <div className="min-w-0 xl:order-2 xl:sticky xl:top-20">
              <ProductPanel
                product={panelItem}
                forecast={panelForecast?.series ?? null}
                forecastLoading={panelForecastLoading}
                forecastError={panelForecastError}
                onRetryForecast={() => void fetchPanelForecast(panelItem.id)}
                explanation={panelExplain}
                explainLoading={panelExplainLoading}
                explainError={panelExplainError}
                onRetryExplain={() => void fetchPanelExplain(panelItem.id)}
                onClose={handleClosePanel}
                onOpenDetail={() => {
                  detailOriginRef.current = { kind: "row", id: panelItem.id };
                  setDetailTarget({ id: panelItem.id, itemId: panelItem.item_id });
                }}
              />
            </div>
          )}

          {/* Tabla */}
          <section
            ref={listRef}
            tabIndex={-1}
            aria-label={filter === "alerts" ? "Lista de alertas sin ventas" : "Todos los productos"}
            className="min-w-0 overflow-hidden rounded-xl border border-dc-line bg-dc-surface focus:outline-none xl:order-1"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-dc-line px-3.5 py-2.5 text-xs text-dc-muted">
              <span role="status" className="tabular-nums">
                {filter === "alerts"
                  ? `${formatEs(filteredItems.length, 0)} de ${formatEs(activeItems?.length ?? 0, 0)} alertas`
                  : filteredItems.length === 0
                    ? "0 resultados"
                    : `${formatEs(paginatedAll.from, 0)}–${formatEs(paginatedAll.to, 0)} de ${formatEs(paginatedAll.total, 0)}`}
              </span>
              {filter === "alerts" && batchLoading && (
                <span className="inline-flex items-center gap-1.5 text-dc-muted">
                  <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin text-dc-indigo" />
                  Cargando previsiones…
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              {filter === "alerts" ? (
                <table className="w-full border-collapse text-[11px] sm:text-[13px]">
                  <thead className="bg-dc-raised text-[11px] text-dc-muted sm:text-[12px]">
                    <tr className="border-b border-dc-line">
                      <th className="py-2 pr-1 pl-2 text-left font-medium sm:pr-2 sm:pl-3.5">
                        Producto
                      </th>
                      <th className="hidden px-2 py-2 text-left font-medium sm:table-cell">
                        Evolución
                      </th>
                      <th className="px-1 py-2 text-right font-medium whitespace-nowrap sm:px-2">
                        Sin ventas
                      </th>
                      <th className="px-1 py-2 text-right font-medium whitespace-nowrap sm:px-2">
                        <span className="sm:hidden" aria-hidden="true">
                          Prev.
                        </span>
                        <span className="sr-only sm:not-sr-only">Previsto 28 días</span>
                      </th>
                      <th className="px-1 py-2 text-right font-medium whitespace-nowrap sm:px-2">
                        <span className="md:hidden" aria-hidden="true">
                          Ped.
                        </span>
                        <span className="sr-only md:not-sr-only">Pedido 28 días</span>
                      </th>
                      <th className="py-2 pr-2 pl-1 text-right font-medium sm:pr-3.5 sm:pl-2">
                        <span className="sr-only sm:not-sr-only">Acción</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dc-line">
                    {visibleRows.map((item) => {
                      const cached = alertForecasts.get(item.id);
                      const totals = cached ? forecastTotals(cached.series) : null;
                      const isExpanded = panelItem?.id === item.id;
                      const catColor = CATEGORY_COLORS[item.cat_id] || THEME.indigo;
                      const daysText = formatDaysSinceLastSale(item.days_since_last_sale);
                      const daysCompact =
                        item.days_since_last_sale === null
                          ? "Nunca"
                          : `${item.days_since_last_sale} d`;
                      const prevLabel = totals
                        ? formatUnits(totals.mean).replace(/ uds$/, "")
                        : batchLoading
                          ? "…"
                          : "n/d";
                      return (
                        <tr
                          key={item.id}
                          className={isExpanded ? "bg-dc-raised" : "hover:bg-dc-raised/60"}
                        >
                          <td className="py-2 pr-1 pl-2 font-medium text-dc-ink tabular-nums sm:whitespace-nowrap sm:pr-2 sm:pl-3.5">
                            <span className="block break-all sm:break-normal">{item.item_id}</span>
                            <span className="mt-0.5 flex items-center gap-1 text-[10px] font-normal text-dc-muted sm:text-[11px]">
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 shrink-0 rounded-[2px]"
                                style={{ backgroundColor: catColor }}
                              />
                              {item.cat_id}
                            </span>
                          </td>
                          <td className="hidden px-2 py-2 sm:table-cell">
                            {cached ? (
                              <MiniSparkline series={cached.series} width={88} height={26} />
                            ) : batchLoading ? (
                              <span className="text-xs text-dc-muted">…</span>
                            ) : (
                              <span className="text-xs text-dc-muted">n/d</span>
                            )}
                          </td>
                          <td className="px-1 py-2 text-right font-medium whitespace-nowrap text-dc-amber tabular-nums sm:px-2">
                            <span className="sm:hidden" aria-hidden="true">
                              {daysCompact}
                            </span>
                            <span className="sr-only sm:not-sr-only">{daysText}</span>
                          </td>
                          <td className="px-1 py-2 text-right whitespace-nowrap text-dc-ink tabular-nums sm:px-2">
                            {prevLabel}
                          </td>
                          <td className="px-1 py-2 text-right font-medium whitespace-nowrap text-dc-ink tabular-nums sm:px-2">
                            {totals ? formatEs(totals.order, 0) : batchLoading ? "…" : "n/d"}
                          </td>
                          <td className="py-2 pr-2 pl-1 text-right whitespace-nowrap sm:pr-3.5 sm:pl-2">
                            <button
                              ref={(el) => {
                                if (el) {
                                  rowButtonRefs.current.set(item.id, el);
                                } else {
                                  rowButtonRefs.current.delete(item.id);
                                }
                              }}
                              type="button"
                              aria-expanded={isExpanded}
                              aria-label={`Inspeccionar ${item.item_id}`}
                              onClick={() => openPanelFor(item)}
                              className={`inline-flex min-h-7 min-w-7 items-center justify-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium transition sm:px-2 ${
                                isExpanded
                                  ? "border-dc-indigo bg-dc-indigo/15 text-dc-ink"
                                  : "border-dc-line bg-dc-raised text-dc-ink hover:border-dc-control"
                              }`}
                            >
                              <span className="hidden sm:inline">Inspeccionar</span>
                              <ArrowRight
                                aria-hidden="true"
                                className="h-3.5 w-3.5 shrink-0 sm:h-3 sm:w-3"
                              />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {visibleRows.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-3 py-8 text-center text-sm text-dc-muted">
                          No hay alertas que coincidan con el filtro.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              ) : (
                <table className="w-full border-collapse text-[12px] sm:text-[13px]">
                  <thead className="bg-dc-raised text-[11px] text-dc-muted sm:text-[12px]">
                    <tr className="border-b border-dc-line">
                      <th className="py-2 pr-1 pl-2.5 text-left font-medium sm:pr-2 sm:pl-3.5">
                        Producto
                      </th>
                      <th className="hidden px-2 py-2 text-left font-medium sm:table-cell">
                        Categoría
                      </th>
                      <th className="px-1 py-2 text-right font-medium whitespace-nowrap sm:px-2">
                        Sin ventas
                      </th>
                      <th className="hidden px-2 py-2 text-left font-medium md:table-cell">
                        Aviso
                      </th>
                      <th className="py-2 pr-2.5 pl-1 text-right font-medium sm:pr-3.5 sm:pl-2">
                        Acción
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dc-line">
                    {visibleRows.map((item) => {
                      const isExpanded = panelItem?.id === item.id;
                      const catColor = CATEGORY_COLORS[item.cat_id] || THEME.indigo;
                      return (
                        <tr
                          key={item.id}
                          className={isExpanded ? "bg-dc-raised" : "hover:bg-dc-raised/60"}
                        >
                          <td className="py-2 pr-1 pl-2.5 font-medium whitespace-nowrap text-dc-ink tabular-nums sm:pr-2 sm:pl-3.5">
                            <span className="block">{item.item_id}</span>
                            <span className="mt-0.5 flex items-center gap-1 text-[11px] font-normal text-dc-muted sm:hidden">
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 shrink-0 rounded-[2px]"
                                style={{ backgroundColor: catColor }}
                              />
                              {item.cat_id}
                            </span>
                          </td>
                          <td className="hidden px-2 py-2 whitespace-nowrap text-dc-muted sm:table-cell">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 shrink-0 rounded-[2px]"
                                style={{ backgroundColor: catColor }}
                              />
                              {item.cat_id}
                            </span>
                          </td>
                          <td
                            className={`px-1 py-2 text-right whitespace-nowrap tabular-nums sm:px-2 ${
                              item.warning ? "font-medium text-dc-amber" : "text-dc-muted"
                            }`}
                          >
                            {formatDaysSinceLastSale(item.days_since_last_sale)}
                          </td>
                          <td className="hidden px-2 py-2 text-xs md:table-cell">
                            {item.warning ? (
                              <span className="font-medium text-dc-amber">Alerta</span>
                            ) : (
                              <span className="text-dc-muted">—</span>
                            )}
                          </td>
                          <td className="py-2 pr-2.5 pl-1 text-right whitespace-nowrap sm:pr-3.5 sm:pl-2">
                            <button
                              ref={(el) => {
                                if (el) {
                                  rowButtonRefs.current.set(item.id, el);
                                } else {
                                  rowButtonRefs.current.delete(item.id);
                                }
                              }}
                              type="button"
                              aria-expanded={isExpanded}
                              aria-label={`Inspeccionar ${item.item_id}`}
                              onClick={() => openPanelFor(item)}
                              className={`inline-flex min-h-7 min-w-7 items-center justify-center gap-1 rounded-md border px-1.5 py-0.5 text-xs font-medium transition sm:px-2 ${
                                isExpanded
                                  ? "border-dc-indigo bg-dc-indigo/15 text-dc-ink"
                                  : "border-dc-line bg-dc-raised text-dc-ink hover:border-dc-control"
                              }`}
                            >
                              <span className="hidden sm:inline">Inspeccionar</span>
                              <ArrowRight
                                aria-hidden="true"
                                className="h-3.5 w-3.5 shrink-0 sm:h-3 sm:w-3"
                              />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {visibleRows.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-8 text-center text-sm text-dc-muted">
                          No hay productos que coincidan con el filtro.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              )}
            </div>

            {/* Paginación solo en «Todos los productos» (CA2) */}
            {filter === "all" && paginatedAll.total > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dc-line px-3.5 py-2.5 text-xs text-dc-muted">
                <span className="tabular-nums">
                  {formatEs(paginatedAll.from, 0)}–{formatEs(paginatedAll.to, 0)} de{" "}
                  {formatEs(paginatedAll.total, 0)} · Página {paginatedAll.page} de{" "}
                  {paginatedAll.pageCount}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={paginatedAll.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-dc-control bg-dc-bg px-2.5 py-1 font-medium text-dc-ink transition hover:bg-dc-raised disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5" />
                    Anterior
                  </button>
                  <button
                    type="button"
                    disabled={paginatedAll.page >= paginatedAll.pageCount}
                    onClick={() => setPage((p) => Math.min(paginatedAll.pageCount, p + 1))}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-dc-control bg-dc-bg px-2.5 py-1 font-medium text-dc-ink transition hover:bg-dc-raised disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Siguiente
                    <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
