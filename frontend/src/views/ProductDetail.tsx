import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  ChevronRight,
  Loader2,
  Package,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { KpiCard } from "../components/KpiCard";
import { api } from "../lib/api";
import { createSequence } from "../lib/connection";
import {
  formatDaysSinceLastSale,
  formatEs,
  formatPct,
  TOOLTIP_STYLE,
} from "../lib/format";
import { forecastTotals, niceAxis, sparklineMax } from "../lib/productList";
import {
  dailyView,
  factorScale,
  formatDayOption,
  formatDayShort,
  formatFactor,
  formatUnits,
  summaryView,
} from "../lib/shapView";
import { featuredLabel } from "../lib/productList";
import { THEME } from "../lib/theme";
import type { ExplainResponse, ForecastSeriesItem, SeriesListItem } from "../types/api";

export const FEATURED_IDS = ["FOODS_3_090", "FOODS_3_524", "HOUSEHOLD_1_001", "HOBBIES_1_001"];

interface ProductDetailProps {
  productId: string;
  itemLabel: string;
  alertIds: string[];
  alerts: SeriesListItem[] | null;
  apiReady: boolean;
  apiDown: boolean;
  onSelectQuickSku: (itemId: string) => void;
  onBack: () => void;
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(query).matches : false,
  );

  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);
    setMatches(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);

  return matches;
}

export function ProductDetail({
  productId,
  itemLabel,
  alertIds,
  alerts,
  apiReady,
  apiDown,
  onSelectQuickSku,
  onBack,
}: ProductDetailProps) {
  const [showHistory, setShowHistory] = useState(true);
  const [showOrder, setShowOrder] = useState(true);
  const [shapMode, setShapMode] = useState<"summary" | "daily">("summary");
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(0);

  const [forecastSeries, setForecastSeries] = useState<ForecastSeriesItem | null>(null);
  const [intervalLevel, setIntervalLevel] = useState<number>(0.8);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastError, setForecastError] = useState<string | null>(null);

  const [explanation, setExplanation] = useState<ExplainResponse | null>(null);
  const [explainLoading, setExplainLoading] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);

  const isCompact = useMediaQuery("(max-width: 639px)");
  const prefersReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");

  const titleRef = useRef<HTMLHeadingElement>(null);
  const explainRef = useRef<HTMLDivElement>(null);
  const forecastSeqRef = useRef(createSequence());
  const explainSeqRef = useRef(createSequence());

  const alertIdsKey = alertIds.join(",");

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "auto" });
    titleRef.current?.focus({ preventScroll: true });
  }, [productId]);

  const loadForecast = useCallback(async () => {
    if (!apiReady || !productId) return;
    const token = forecastSeqRef.current.next();
    const cached = api.peekForecast(productId);
    if (cached) {
      setForecastSeries(cached.series);
      setIntervalLevel(cached.intervalLevel);
      setForecastLoading(false);
      setForecastError(null);
      return;
    }

    setForecastSeries(null);
    setForecastLoading(true);
    setForecastError(null);
    try {
      const currentAlerts = alertIdsKey ? alertIdsKey.split(",") : [];
      const res = await api.loadProductForecast(productId, currentAlerts);
      if (!forecastSeqRef.current.isCurrent(token)) return;
      setForecastSeries(res.series);
      setIntervalLevel(res.intervalLevel);
    } catch {
      if (!forecastSeqRef.current.isCurrent(token)) return;
      setForecastError(
        "No se pudo cargar la previsión. Comprueba la conexión o vuelve a intentarlo.",
      );
    } finally {
      if (forecastSeqRef.current.isCurrent(token)) {
        setForecastLoading(false);
      }
    }
  }, [apiReady, productId, alertIdsKey]);

  const loadExplanation = useCallback(async () => {
    if (!apiReady || !productId) return;
    const token = explainSeqRef.current.next();
    setExplanation(null);
    setExplainLoading(true);
    setExplainError(null);
    try {
      const res = await api.explain(productId);
      if (!explainSeqRef.current.isCurrent(token)) return;
      setExplanation(res);
      setSelectedDayIndex(0);
    } catch {
      if (!explainSeqRef.current.isCurrent(token)) return;
      setExplainError(
        "No se pudo cargar la explicación de variables. Comprueba la conexión o vuelve a intentarlo.",
      );
    } finally {
      if (explainSeqRef.current.isCurrent(token)) {
        setExplainLoading(false);
      }
    }
  }, [apiReady, productId]);

  useEffect(() => {
    void loadForecast();
  }, [loadForecast]);

  useEffect(() => {
    void loadExplanation();
  }, [loadExplanation]);

  const chartData = useMemo(() => {
    if (!forecastSeries) return [];
    const points: Array<{
      date: string;
      label: string;
      sales?: number;
      mean?: number;
      band?: [number, number];
      order_qty?: number;
    }> = [];

    if (showHistory && forecastSeries.history) {
      for (const h of forecastSeries.history) {
        points.push({
          date: h.date,
          label: formatDayShort(h.date),
          sales: h.sales,
        });
      }
    }

    for (const f of forecastSeries.forecast) {
      points.push({
        date: f.date,
        label: formatDayShort(f.date),
        mean: f.mean,
        band: [f.lo_80, f.hi_80],
        order_qty: f.order_qty,
      });
    }
    return points;
  }, [forecastSeries, showHistory]);

  const yAxis = useMemo(() => {
    if (!forecastSeries) return niceAxis(1);
    let maxVal = sparklineMax(forecastSeries);
    for (const f of forecastSeries.forecast) {
      if (f.hi_80 > maxVal) maxVal = f.hi_80;
      if (showOrder && f.order_qty > maxVal) maxVal = f.order_qty;
    }
    return niceAxis(maxVal);
  }, [forecastSeries, showOrder]);

  const yAxisDecimals = useMemo(() => {
    if (yAxis.ticks.length < 2) return 0;
    const step = yAxis.ticks[1] - yAxis.ticks[0];
    if (step >= 1) return 0;
    return Math.max(1, -Math.floor(Math.log10(step) + 1e-12));
  }, [yAxis.ticks]);

  const lastHistoryDate = useMemo(() => {
    const hist = forecastSeries?.history;
    if (!hist || hist.length === 0) return null;
    return formatDayShort(hist[hist.length - 1].date);
  }, [forecastSeries]);

  const originLabel = useMemo(() => {
    if (!showHistory || !lastHistoryDate) return null;
    return lastHistoryDate;
  }, [showHistory, lastHistoryDate]);

  const shapView = useMemo(() => {
    if (!explanation) return { rows: [], total: 0 };
    return shapMode === "summary"
      ? summaryView(explanation, 10)
      : dailyView(explanation, selectedDayIndex, 10);
  }, [explanation, shapMode, selectedDayIndex]);

  const shapScale = useMemo(
    () => factorScale(shapView.rows.map((r) => r.phi), isCompact ? 5 : 7),
    [shapView.rows, isCompact],
  );

  const shapTickLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const tick of shapScale.ticks) {
      map.set(tick.phi.toFixed(6), tick.label);
    }
    return map;
  }, [shapScale.ticks]);

  const totals = forecastSeries ? forecastTotals(forecastSeries) : { mean: 0, order: 0 };
  const totalMean = totals.mean;
  const totalOrder = totals.order;
  const safetyBufferPct = totalMean >= 1 ? ((totalOrder - totalMean) / totalMean) * 100 : null;
  const orderBadge =
    safetyBufferPct !== null && safetyBufferPct >= 0
      ? `+${formatEs(safetyBufferPct, 0)}\u00a0% sobre lo previsto`
      : undefined;

  const domainSpan = shapScale.domain[1] - shapScale.domain[0] || 1;
  const zeroPct = ((0 - shapScale.domain[0]) / domainSpan) * 100;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="mb-2.5 inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-dc-control bg-dc-surface px-3 py-1 text-xs font-medium text-dc-ink transition hover:bg-dc-raised"
          >
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
            Volver
          </button>
          <h1
            ref={titleRef}
            tabIndex={-1}
            className="font-display text-2xl font-semibold tracking-[-0.02em] text-dc-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dc-indigo"
          >
            Detalle de producto · <span className="text-dc-indigo tabular-nums">{itemLabel}</span>
          </h1>
          <p className="mt-0.5 text-sm text-dc-muted">
            Previsión a 28 días, banda del {formatPct(intervalLevel * 100, 0)}, pedido recomendado y
            variables con más peso.
          </p>
        </div>

        {/* Accesos rápidos */}
        <div className="flex flex-wrap gap-2" role="group" aria-label="Accesos rápidos a detalle">
          {FEATURED_IDS.map((id) => {
            const isActive = itemLabel === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectQuickSku(id)}
                aria-pressed={isActive}
                className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  isActive
                    ? "border-dc-accent bg-dc-accent text-white"
                    : "border-dc-control bg-dc-surface text-dc-muted hover:text-dc-ink"
                }`}
              >
                {featuredLabel(id, alerts)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Estado de la carga para lectores de pantalla (los errores van con role="alert") */}
      <p role="status" className="sr-only">
        {forecastLoading || explainLoading
          ? "Cargando previsión y explicación…"
          : forecastSeries && explanation
            ? "Previsión y explicación cargadas."
            : ""}
      </p>

      {!apiReady && (
        <div className="rounded-xl border border-dashed border-dc-control bg-dc-surface p-8 text-center text-sm text-dc-muted">
          {apiDown
            ? "No hay conexión con la API. Pulsa «Reintentar» en el aviso de arriba para cargar la previsión."
            : "Esperando a que despierte la API para calcular la previsión y la explicación de variables…"}
        </div>
      )}

      {apiReady && forecastError && (
        <div
          role="alert"
          className="rounded-xl border border-dc-danger/40 bg-dc-danger/10 p-4 text-sm text-dc-ink"
        >
          <p>{forecastError}</p>
          <button
            type="button"
            onClick={() => {
              titleRef.current?.focus();
              void loadForecast();
            }}
            className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-dc-control bg-dc-raised px-3 py-1 text-xs font-medium text-dc-ink transition hover:border-dc-indigo"
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
            Reintentar previsión
          </button>
        </div>
      )}

      {apiReady && forecastLoading && !forecastSeries && (
        <div className="flex items-center justify-center gap-3 rounded-xl border border-dc-line bg-dc-surface p-8 text-sm text-dc-muted">
          <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-dc-indigo" />
          Calculando previsión para <span className="font-semibold text-dc-ink">{itemLabel}</span>…
        </div>
      )}

      {apiReady && forecastSeries && (
        <>
          {forecastSeries.warning && (
            <div className="flex items-start gap-2.5 rounded-xl border border-dc-amber/40 bg-dc-amber/10 px-4 py-3 text-sm text-dc-ink">
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0 text-dc-amber"
              />
              <div>
                <p className="font-semibold">Alerta de producto sin ventas recientes</p>
                <p className="mt-0.5 text-xs text-dc-muted">{forecastSeries.warning}</p>
              </div>
            </div>
          )}

          {/* KPIs del producto */}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 xl:grid-cols-4">
            <KpiCard
              compact
              title="Previsto 28 días"
              value={formatUnits(totalMean)}
              subtitle={`Media diaria: ${formatUnits(totalMean / 28)}/día`}
              icon={<TrendingUp aria-hidden="true" className="h-4 w-4" />}
            />
            <KpiCard
              compact
              title="Pedido 28 días"
              value={`${formatEs(totalOrder, 0)} uds`}
              badge={orderBadge}
              badgeTone="emerald"
              subtitle="Redondeado a unidades enteras"
              icon={<Package aria-hidden="true" className="h-4 w-4" />}
            />
            <KpiCard
              compact
              title="Cuantil τ*"
              value={formatEs(forecastSeries.tau, 3)}
              badge={forecastSeries.cat_id}
              badgeTone="indigo"
              subtitle="Parte de los días que el pedido busca cubrir, según los costes supuestos."
              icon={<Target aria-hidden="true" className="h-4 w-4" />}
            />
            <KpiCard
              compact
              title="Sin ventas"
              value={formatDaysSinceLastSale(forecastSeries.days_since_last_sale)}
              badge={
                forecastSeries.days_since_last_sale === null
                  ? "Sin ventas"
                  : forecastSeries.warning
                    ? "Alerta"
                    : "Sin alerta"
              }
              badgeTone={
                forecastSeries.days_since_last_sale === null
                  ? "slate"
                  : forecastSeries.warning
                    ? "amber"
                    : "emerald"
              }
              subtitle={
                lastHistoryDate
                  ? `Hasta el ${lastHistoryDate}, último día con datos`
                  : "Hasta el último día con datos"
              }
              icon={<Calendar aria-hidden="true" className="h-4 w-4" />}
            />
          </div>

          {/* Gráfica de previsión */}
          <section className="rounded-xl border border-dc-line bg-dc-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-dc-ink">
                  Serie temporal y previsión a 28 días
                </h2>
                <p className="mt-0.5 text-xs text-dc-muted">
                  Ventas recientes, previsión media, banda del {formatPct(intervalLevel * 100, 0)} y
                  pedido diario recomendado.
                  {showHistory && " La línea «Último dato» marca el último día con datos."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setShowHistory((v) => !v)}
                  aria-pressed={showHistory}
                  className={`min-h-8 rounded-lg border px-2.5 py-1 font-medium transition ${
                    showHistory
                      ? "border-dc-accent bg-dc-accent text-white"
                      : "border-dc-control bg-dc-surface text-dc-muted hover:text-dc-ink"
                  }`}
                >
                  Ventas 56 días
                </button>
                <button
                  type="button"
                  onClick={() => setShowOrder((v) => !v)}
                  aria-pressed={showOrder}
                  className={`min-h-8 rounded-lg border px-2.5 py-1 font-medium transition ${
                    showOrder
                      ? "border-dc-accent bg-dc-accent text-white"
                      : "border-dc-control bg-dc-surface text-dc-muted hover:text-dc-ink"
                  }`}
                >
                  Pedido τ*
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-dc-muted">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-0.5 w-3.5 rounded-full bg-dc-muted" />
                Ventas reales
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-0.5 w-3.5 rounded-full bg-dc-indigo" />
                Previsión
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-3.5 rounded-xs border border-dc-indigo/40 bg-dc-indigo/20"
                />
                Banda {formatPct(intervalLevel * 100, 0)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-xs bg-dc-cyan/70" />
                Pedido τ*
              </span>
            </div>

            <figure
              className="mt-3 h-64 sm:h-72"
              aria-label={`Gráfica temporal: ventas reales en gris, previsión media en índigo, banda del ${formatPct(intervalLevel * 100, 0)} en índigo tenue y pedido diario en cian.`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  accessibilityLayer
                  data={chartData}
                  margin={{ top: 24, right: 16, left: -4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: THEME.muted }}
                    minTickGap={24}
                  />
                  <YAxis
                    domain={[0, yAxis.max]}
                    ticks={yAxis.ticks}
                    tick={{ fontSize: 11, fill: THEME.muted }}
                    tickFormatter={(val: number) => formatEs(val, yAxisDecimals)}
                    width={42}
                  />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(value: unknown, name: string) => {
                      if (name === "band" && Array.isArray(value)) {
                        return [
                          `${formatEs(Number(value[0]), 2)} – ${formatEs(Number(value[1]), 2)} uds`,
                          `Banda ${formatPct(intervalLevel * 100, 0)}`,
                        ];
                      }
                      const labels: Record<string, string> = {
                        sales: "Ventas reales",
                        mean: "Previsión (media)",
                        order_qty: "Pedido τ*",
                      };
                      const numeric = Number(value);
                      return [
                        name === "order_qty" ? `${formatEs(numeric, 0)} uds` : formatUnits(numeric),
                        labels[name] || name,
                      ];
                    }}
                  />
                  {originLabel && (
                    <ReferenceLine
                      x={originLabel}
                      stroke={THEME.neutral}
                      strokeDasharray="4 4"
                      label={{
                        value: "Último dato",
                        position: "top",
                        offset: 8,
                        fill: THEME.ink,
                        fontSize: 11,
                      }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="band"
                    stroke="none"
                    fill={THEME.indigo}
                    fillOpacity={0.18}
                    isAnimationActive={false}
                  />
                  {showOrder && (
                    <Bar
                      dataKey="order_qty"
                      fill={THEME.cyan}
                      fillOpacity={0.65}
                      radius={[3, 3, 0, 0]}
                      barSize={8}
                      isAnimationActive={!prefersReducedMotion}
                    />
                  )}
                  {showHistory && (
                    <Line
                      type="monotone"
                      dataKey="sales"
                      stroke={THEME.muted}
                      strokeWidth={1.75}
                      dot={false}
                      isAnimationActive={!prefersReducedMotion}
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="mean"
                    stroke={THEME.indigo}
                    strokeWidth={2.5}
                    dot={false}
                    isAnimationActive={!prefersReducedMotion}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </figure>
          </section>
        </>
      )}

      {/* Explicabilidad SHAP (estado independiente de /forecast) */}
      <div
        ref={explainRef}
        tabIndex={-1}
        role="group"
        aria-label="Explicación de la previsión"
        className="focus:outline-none"
      >
      {apiReady && explainLoading && !explanation && (
        <div className="flex items-center justify-center gap-3 rounded-xl border border-dc-line bg-dc-surface p-6 text-sm text-dc-muted">
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-dc-indigo" />
          Calculando qué variables pesan en{" "}
          <span className="font-semibold text-dc-ink">{itemLabel}</span>…
        </div>
      )}

      {apiReady && explainError && !explanation && (
        <div
          role="alert"
          className="rounded-xl border border-dc-danger/40 bg-dc-danger/10 p-4 text-sm text-dc-ink"
        >
          <p>{explainError}</p>
          <button
            type="button"
            onClick={() => {
              explainRef.current?.focus({ preventScroll: true });
              void loadExplanation();
            }}
            className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-dc-control bg-dc-raised px-3 py-1 text-xs font-medium text-dc-ink transition hover:border-dc-indigo"
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
            Reintentar explicación
          </button>
        </div>
      )}

      {apiReady && explanation && (
        <section className="rounded-xl border border-dc-line bg-dc-surface p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-dc-ink">
                <Sparkles aria-hidden="true" className="h-4 w-4 shrink-0 text-dc-indigo" />
                Qué pesa en esta previsión
              </h2>
              <p className="mt-0.5 max-w-[70ch] text-xs leading-relaxed text-dc-muted">
                SHAP estima cuánto multiplica cada variable la previsión: ×2 la duplica y ×0,5
                la reduce a la mitad. Punto de partida:{" "}
                <span className="font-medium text-dc-ink tabular-nums">
                  {formatUnits(Math.exp(explanation.base_value))}/día
                </span>
                .
              </p>
            </div>

            <div className="flex max-w-full flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Modo de explicación"
                className="inline-flex rounded-lg border border-dc-line bg-dc-bg p-0.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => setShapMode("summary")}
                  aria-pressed={shapMode === "summary"}
                  className={`min-h-8 rounded-md px-2.5 py-1 font-medium whitespace-nowrap transition ${
                    shapMode === "summary"
                      ? "bg-dc-accent text-white"
                      : "text-dc-muted hover:text-dc-ink"
                  }`}
                >
                  Media de 28 días
                </button>
                <button
                  type="button"
                  onClick={() => setShapMode("daily")}
                  aria-pressed={shapMode === "daily"}
                  className={`min-h-8 rounded-md px-2.5 py-1 font-medium whitespace-nowrap transition ${
                    shapMode === "daily"
                      ? "bg-dc-accent text-white"
                      : "text-dc-muted hover:text-dc-ink"
                  }`}
                >
                  Día concreto
                </button>
              </div>

              {shapMode === "daily" && (
                <select
                  aria-label="Día de la previsión"
                  value={selectedDayIndex}
                  onChange={(e) => setSelectedDayIndex(Number(e.target.value))}
                  style={{ colorScheme: "dark" }}
                  className="min-h-8 max-w-full rounded-lg border border-dc-control bg-dc-surface px-2.5 py-1 text-xs text-dc-ink"
                >
                  {explanation.daily.map((d, idx) => (
                    <option
                      key={d.date}
                      value={idx}
                      className="bg-dc-surface text-dc-ink"
                    >
                      {formatDayOption(d.date, Math.exp(d.raw_score))}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-dc-muted">
            <span>
              Se muestran las {shapView.rows.length} variables con más peso de las {shapView.total}{" "}
              del modelo.
            </span>
            <span className="inline-flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-xs bg-dc-indigo" />
                Sube
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-2.5 w-2.5 rounded-xs bg-dc-cyan" />
                Baja
              </span>
            </span>
          </div>

          {isCompact ? (
            <figure
              className="mt-3"
              aria-label="Barras horizontales en escala de multiplicadores: índigo sube la previsión y cian la baja."
            >
              <div className="space-y-2.5">
                {shapView.rows.map((row) => {
                  const endPct = ((row.phi - shapScale.domain[0]) / domainSpan) * 100;
                  const leftPct = Math.min(zeroPct, endPct);
                  const widthPct = Math.max(1.5, Math.abs(endPct - zeroPct));
                  const isUp = row.phi >= 0;
                  return (
                    <div key={row.feature} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="min-w-0 truncate text-dc-ink">{row.label}</span>
                        <span
                          className={`shrink-0 font-medium tabular-nums ${
                            isUp ? "text-dc-indigo" : "text-dc-cyan-text"
                          }`}
                        >
                          {formatFactor(row.factor)}
                        </span>
                      </div>
                      <div
                        className="relative h-4 w-full rounded bg-dc-raised"
                        title={`${row.label}: ${formatFactor(row.factor)} (φ = ${formatEs(row.phi, 4)})`}
                      >
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-0 w-px bg-dc-control"
                          style={{ left: `${zeroPct}%` }}
                        />
                        <span
                          aria-hidden="true"
                          className={`absolute inset-y-0.5 rounded-sm ${
                            isUp ? "bg-dc-indigo" : "bg-dc-cyan"
                          }`}
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              {/* Eje inferior en multiplicadores */}
              <div
                aria-hidden="true"
                className="relative mt-2 h-4 border-t border-dc-line text-[10px] text-dc-muted tabular-nums"
              >
                {shapScale.ticks.map((tick) => {
                  const left = ((tick.phi - shapScale.domain[0]) / domainSpan) * 100;
                  return (
                    <span
                      key={tick.label}
                      className="absolute top-1 -translate-x-1/2 whitespace-nowrap"
                      style={{ left: `${Math.min(96, Math.max(4, left))}%` }}
                    >
                      {tick.label}
                    </span>
                  );
                })}
              </div>
            </figure>
          ) : (
            <figure
              className="mt-3 h-72"
              aria-label="Gráfica de barras horizontales en escala de multiplicadores: índigo sube la previsión y cian la baja."
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={shapView.rows}
                  layout="vertical"
                  margin={{ top: 4, right: 56, left: 4, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis
                    type="number"
                    domain={shapScale.domain}
                    ticks={shapScale.ticks.map((t) => t.phi)}
                    tickFormatter={(val: number) => shapTickLabels.get(val.toFixed(6)) ?? ""}
                    tick={{ fontSize: 11, fill: THEME.muted }}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    interval={0}
                    width={220}
                    tick={({ x, y, payload }: { x?: number; y?: number; payload?: { value?: string } }) => (
                      <text
                        x={x ?? 0}
                        y={y ?? 0}
                        dy={4}
                        textAnchor="end"
                        fill={THEME.ink}
                        fontSize={11}
                      >
                        {payload?.value ?? ""}
                      </text>
                    )}
                  />
                  <ReferenceLine x={0} stroke={THEME.control} strokeWidth={1.5} />
                  <Tooltip
                    cursor={{ fill: "rgba(124,140,255,0.08)" }}
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(_value: number, _name: string, item: { payload?: { factor?: number; phi?: number } }) => {
                      const phi = item.payload?.phi ?? 0;
                      const factor = item.payload?.factor ?? Math.exp(phi);
                      return [
                        `${formatFactor(factor)} (φ = ${formatEs(phi, 4)})`,
                        "Efecto en la previsión",
                      ];
                    }}
                  />
                  <Bar
                    dataKey="phi"
                    radius={[3, 3, 3, 3]}
                    isAnimationActive={!prefersReducedMotion}
                    label={{
                      position: "right",
                      fill: THEME.ink,
                      fontSize: 11,
                      formatter: (val: number) => formatFactor(Math.exp(val)),
                    }}
                  >
                    {shapView.rows.map((entry) => (
                      <Cell
                        key={entry.feature}
                        fill={entry.phi >= 0 ? THEME.indigo : THEME.cyan}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </figure>
          )}

          <details className="group mt-3 text-xs text-dc-muted">
            <summary className="inline-flex min-h-7 cursor-pointer list-none items-center gap-1.5 font-medium text-dc-ink [&::-webkit-details-marker]:hidden">
              <ChevronRight
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 text-dc-muted transition-transform group-open:rotate-90"
              />
              Ver valores de la gráfica
            </summary>
            <div className="mt-2 overflow-x-auto rounded-lg border border-dc-line">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-dc-raised text-dc-muted">
                  <tr className="border-b border-dc-line">
                    <th scope="col" className="px-3 py-1.5 font-medium">
                      Variable
                    </th>
                    <th scope="col" className="px-3 py-1.5 text-right font-medium">
                      Factor
                    </th>
                    <th scope="col" className="px-3 py-1.5 text-right font-medium">
                      φ
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dc-line">
                  {shapView.rows.map((row) => (
                    <tr key={row.feature}>
                      <td className="px-3 py-1.5 text-dc-ink">{row.label}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-dc-ink">
                        {formatFactor(row.factor)}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-dc-muted">
                        {formatEs(row.phi, 4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </section>
      )}
      </div>
    </div>
  );
}
