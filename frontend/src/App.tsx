import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  ExternalLink,
  LayoutDashboard,
} from "lucide-react";
import { ApiStatusBanner } from "./components/ApiStatusBanner";
import { FALLBACK_SUMMARY } from "./data/fallbackSummary";
import { api, getApiBaseUrl } from "./lib/api";
import { fullDate } from "./lib/format";
import {
  createSequence,
  resolveConnection,
  statusLabel,
} from "./lib/connection";
import type { ApiStatus, Endpoint, SummarySource } from "./lib/connection";
import type {
  BacktestSummary,
  HealthResponse,
  OverviewResponse,
  SeriesListItem,
} from "./types/api";
import { BacktestingView } from "./views/BacktestingView";
import { OverviewView } from "./views/OverviewView";
import { ProductExplorerView } from "./views/ProductExplorerView";
import type { JumpRequest } from "./views/ProductExplorerView";
import { WhatIfSimulatorView } from "./views/WhatIfSimulatorView";

type TabId = "overview" | "explorer" | "simulator" | "backtesting";

const NAV_ITEMS: Array<{ id: TabId; label: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Resumen ejecutivo", icon: LayoutDashboard },
  { id: "explorer", label: "Productos", icon: AlertTriangle },
  { id: "simulator", label: "Simulador What-If", icon: Calculator },
  { id: "backtesting", label: "Backtesting W1–W4", icon: BarChart3 },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("overview");

  const [apiStatus, setApiStatus] = useState<ApiStatus>("waking");
  const [missingEndpoints, setMissingEndpoints] = useState<Endpoint[]>([]);
  const [summarySource, setSummarySource] = useState<SummarySource>("respaldo");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [seriesList, setSeriesList] = useState<SeriesListItem[] | null>(null);
  const [summary, setSummary] = useState<BacktestSummary>(FALLBACK_SUMMARY);
  const [jumpRequest, setJumpRequest] = useState<JumpRequest | null>(null);

  const sequenceRef = useRef(createSequence());
  const jumpSeqRef = useRef(0);
  const summarySourceRef = useRef<SummarySource>("respaldo");

  useEffect(() => {
    summarySourceRef.current = summarySource;
  }, [summarySource]);

  useEffect(() => {
    if (apiStatus !== "waking") return;
    const interval = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [apiStatus]);

  const connectApi = useCallback(async () => {
    const token = sequenceRef.current.next();
    setApiStatus("waking");
    setMissingEndpoints([]);
    setElapsedSeconds(0);
    setErrorMessage(null);
    try {
      const healthRes = await api.health();
      if (!sequenceRef.current.isCurrent(token)) return;
      setHealth(healthRes);

      const [overviewRes, seriesRes, summaryRes] = await Promise.allSettled([
        api.overview(),
        api.series(),
        api.summary(),
      ]);
      if (!sequenceRef.current.isCurrent(token)) return;

      if (overviewRes.status === "fulfilled") setOverview(overviewRes.value);
      if (seriesRes.status === "fulfilled") {
        setSeriesList(seriesRes.value.series);
      }
      if (summaryRes.status === "fulfilled") setSummary(summaryRes.value);

      const resolved = resolveConnection(
        { overview: overviewRes, series: seriesRes, summary: summaryRes },
        summarySourceRef.current,
      );
      setSummarySource(resolved.summarySource);
      summarySourceRef.current = resolved.summarySource;
      setMissingEndpoints(resolved.missing);
      setApiStatus(resolved.status);
    } catch {
      if (!sequenceRef.current.isCurrent(token)) return;
      setApiStatus("error");
      setMissingEndpoints([]);
      setErrorMessage("No se pudo conectar con la API de DemandCast.");
    }
  }, []);

  useEffect(() => {
    void connectApi();
  }, [connectApi]);

  // El botón «Reintentar» desaparece al pulsarlo: el foco pasa al contenido para no perderse.
  const handleRetry = useCallback(() => {
    document.getElementById("contenido")?.focus({ preventScroll: true });
    void connectApi();
  }, [connectApi]);

  const handleInspectProduct = (itemId: string) => {
    jumpSeqRef.current += 1;
    setJumpRequest({ id: itemId, seq: jumpSeqRef.current });
    setActiveTab("explorer");
  };

  const handleSelectNavTab = (tabId: TabId) => {
    setJumpRequest(null);
    setActiveTab(tabId);
  };

  const handleConsumeJump = useCallback((seq: number) => {
    setJumpRequest((prev) => (prev && prev.seq === seq ? null : prev));
  }, []);

  const dotClass =
    apiStatus === "ready"
      ? "bg-dc-cyan"
      : apiStatus === "waking"
        ? "animate-pulse bg-dc-indigo"
        : apiStatus === "partial"
          ? "bg-dc-neutral"
          : "bg-dc-danger";

  const warningCount = overview?.n_warnings;

  return (
    <div className="min-h-screen overflow-x-clip bg-dc-main text-dc-ink lg:grid lg:grid-cols-[212px_minmax(0,1fr)]">
      {/* Enlace de salto: oculto hasta que recibe el foco por teclado */}
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:border focus:border-dc-control focus:bg-dc-raised focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-dc-ink"
      >
        Saltar al contenido
      </a>

      {/* Barra lateral desktop (>= 1024 px) */}
      <aside className="hidden border-r border-dc-line bg-dc-bg lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:px-2.5 lg:py-4">
        <div className="flex items-center gap-2.5 px-2 pb-5">
          <img src="/favicon.svg" alt="" aria-hidden="true" className="h-6 w-6 shrink-0" />
          <span className="font-display text-base font-semibold tracking-tight text-dc-ink">
            DemandCast
          </span>
        </div>

        <nav aria-label="Navegación principal" className="grid gap-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNavTab(item.id)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-[13px] font-medium whitespace-nowrap transition ${
                  active
                    ? "border border-dc-line bg-dc-raised text-dc-ink"
                    : "border border-transparent text-dc-muted hover:text-dc-ink"
                }`}
              >
                <Icon
                  aria-hidden="true"
                  className={`h-4 w-4 shrink-0 ${active ? "text-dc-indigo" : "text-dc-muted"}`}
                />
                <span>{item.label}</span>
                {item.id === "explorer" && warningCount !== undefined && (
                  <span className="ml-auto text-xs text-dc-amber tabular-nums">
                    {warningCount}
                    <span className="sr-only"> alertas</span>
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto border-t border-dc-line px-2 pt-3.5 text-xs leading-relaxed text-dc-muted">
          <p className="font-medium text-dc-ink">Tienda CA_1</p>
          <p>M5, datos públicos de Walmart</p>
          {overview?.origin && (
            <p className="mt-1 tabular-nums">Datos hasta el {fullDate(overview.origin)}</p>
          )}
        </div>
      </aside>

      {/* Columna principal */}
      <div className="flex min-w-0 flex-col">
        {/* Cabecera fija */}
        <header className="sticky top-0 z-30 border-b border-dc-line bg-dc-bg/95 backdrop-blur-md">
          <div className="flex min-w-0 items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
            {/* Logo visible solo por debajo de 1024 px */}
            <div className="flex min-w-0 items-center gap-2 lg:hidden">
              <img src="/favicon.svg" alt="" aria-hidden="true" className="h-6 w-6 shrink-0" />
              <span className="truncate font-display text-sm font-semibold tracking-tight text-dc-ink">
                DemandCast
              </span>
            </div>

            {/* Controles derecha: estado de la API y enlace a Swagger */}
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <div className="inline-flex min-h-7 items-center gap-1.5 rounded-lg border border-dc-line bg-dc-surface px-2 py-1 text-[11px] whitespace-nowrap">
                <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${dotClass}`} />
                <span className="text-dc-muted">{statusLabel(apiStatus, health?.model_version)}</span>
              </div>

              <a
                href={`${getApiBaseUrl()}/docs`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-dc-control bg-dc-surface px-2.5 py-1 text-xs font-medium whitespace-nowrap text-dc-ink transition hover:bg-dc-raised"
              >
                <span>
                  <span className="hidden sm:inline">Documentación de la </span>API
                </span>
                <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" />
              </a>
            </div>
          </div>

          {/* Navegación horizontal (< 1024 px) */}
          <nav
            aria-label="Navegación móvil"
            className="flex gap-1 overflow-x-auto border-t border-dc-line px-3 py-1.5 lg:hidden sm:px-6"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNavTab(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition ${
                    active
                      ? "border border-dc-line bg-dc-raised text-dc-ink"
                      : "border border-transparent bg-dc-surface text-dc-muted hover:text-dc-ink"
                  }`}
                >
                  <Icon
                    aria-hidden="true"
                    className={`h-3.5 w-3.5 shrink-0 ${active ? "text-dc-indigo" : "text-dc-muted"}`}
                  />
                  <span>{item.label}</span>
                  {item.id === "explorer" && warningCount !== undefined && (
                    <span className="text-[11px] text-dc-amber tabular-nums">
                      {warningCount}
                      <span className="sr-only"> alertas</span>
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </header>

        {/* Contenido principal */}
        <main
          id="contenido"
          tabIndex={-1}
          data-summary-source={summarySource}
          className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 focus:outline-none sm:px-6"
        >
          <ApiStatusBanner
            status={apiStatus}
            elapsedSeconds={elapsedSeconds}
            errorMessage={errorMessage}
            missingEndpoints={missingEndpoints}
            onRetry={handleRetry}
          />

          {activeTab === "overview" && (
            <OverviewView
              overview={overview}
              summary={summary}
              apiStatus={apiStatus}
              onSelectProduct={handleInspectProduct}
              onRetry={handleRetry}
            />
          )}

          {activeTab === "explorer" && (
            <ProductExplorerView
              overview={overview}
              seriesList={seriesList}
              apiStatus={apiStatus}
              elapsedSeconds={elapsedSeconds}
              jumpRequest={jumpRequest}
              onConsumeJump={handleConsumeJump}
              onRetry={handleRetry}
            />
          )}

          {activeTab === "simulator" && <WhatIfSimulatorView summary={summary} />}

          {activeTab === "backtesting" && <BacktestingView summary={summary} />}
        </main>

        <footer className="mt-8 border-t border-dc-line py-5 text-center text-xs text-dc-muted">
          Previsión de ventas y pedidos con datos públicos de Walmart (M5) · LightGBM · FastAPI · React
        </footer>
      </div>
    </div>
  );
}
