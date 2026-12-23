import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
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
  featureLabel,
  formatDaysSinceLastSale,
  formatEs,
  formatPct,
  shortDate,
  TOOLTIP_STYLE,
} from "../lib/format";
import { forecastTotals } from "../lib/productList";
import { THEME } from "../lib/theme";
import type {
  ExplainResponse,
  ForecastSeriesItem,
} from "../types/api";

export const FEATURED_SKUS = [
  { id: "FOODS_3_090", label: "FOODS_3_090 (Top ventas)" },
  { id: "FOODS_3_524", label: "FOODS_3_524 (Alerta 52d)" },
  { id: "HOUSEHOLD_1_001", label: "HOUSEHOLD_1_001" },
  { id: "HOBBIES_1_001", label: "HOBBIES_1_001" },
];

interface ProductDetailProps {
  productId: string;
  itemLabel: string;
  alertIds: string[];
  apiReady: boolean;
  onSelectQuickSku: (itemId: string) => void;
  onBack: () => void;
}

export function ProductDetail({
  productId,
  itemLabel,
  alertIds,
  apiReady,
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

  const titleRef = useRef<HTMLHeadingElement>(null);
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
      setForecastError("No se pudo cargar la previsión.");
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
      setExplainError("No se pudo cargar la explicación.");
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
          label: shortDate(h.date),
          sales: h.sales,
        });
      }
    }

    for (const f of forecastSeries.forecast) {
      points.push({
        date: f.date,
        label: shortDate(f.date),
        mean: Number(f.mean.toFixed(2)),
        band: [Number(f.lo_80.toFixed(2)), Number(f.hi_80.toFixed(2))],
        order_qty: f.order_qty,
      });
    }
    return points;
  }, [forecastSeries, showHistory]);

  const originLabel = useMemo(() => {
    const hist = forecastSeries?.history;
    if (!showHistory || !hist || hist.length === 0) return null;
    return shortDate(hist[hist.length - 1].date);
  }, [forecastSeries, showHistory]);

  const shapChartData = useMemo(() => {
    if (!explanation) return [];
    if (shapMode === "summary") {
      return explanation.summary.slice(0, 10).map((row) => ({
        name: `${featureLabel(row.feature)} (×${formatEs(row.factor, 2)})`,
        feature: row.feature,
        phi: Number(row.mean_shap.toFixed(4)),
      }));
    }

    const dayRow = explanation.daily[selectedDayIndex];
    if (!dayRow) return [];
    const entries: Array<{ name: string; feature: string; phi: number }> = [];
    for (const [key, val] of Object.entries(dayRow)) {
      if (!key.startsWith("phi_")) continue;
      const feat = key.slice(4);
      const phi = Number(val);
      entries.push({
        name: `${featureLabel(feat)} (×${formatEs(Math.exp(phi), 2)})`,
        feature: feat,
        phi: Number(phi.toFixed(4)),
      });
    }
    return entries.sort((a, b) => Math.abs(b.phi) - Math.abs(a.phi)).slice(0, 10);
  }, [explanation, shapMode, selectedDayIndex]);

  const totals = forecastSeries ? forecastTotals(forecastSeries) : { mean: 0, order: 0 };
  const totalMean = totals.mean;
  const totalOrder = totals.order;
  const safetyBufferPct = totalMean > 0 ? ((totalOrder - totalMean) / totalMean) * 100 : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="mb-3 inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-dc-control bg-dc-surface px-3 py-1 text-xs font-medium text-dc-ink transition hover:bg-dc-raised"
          >
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
            Volver
          </button>
          <h1
            ref={titleRef}
            tabIndex={-1}
            className="font-display text-2xl font-bold tracking-tight text-dc-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dc-indigo"
          >
            Detalle de producto · <span className="font-mono text-dc-indigo">{itemLabel}</span>
          </h1>
          <p className="mt-1 text-sm text-dc-muted">
            Previsión a 28 días, banda conformal 80 %, pedido recomendado y explicabilidad día a día.
          </p>
        </div>

        {/* Accesos rápidos */}
        <div className="flex flex-wrap gap-2">
          {FEATURED_SKUS.map((sku) => (
            <button
              key={sku.id}
              type="button"
              onClick={() => onSelectQuickSku(sku.id)}
              aria-pressed={itemLabel === sku.id}
              className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                itemLabel === sku.id
                  ? "border-dc-indigo bg-dc-indigo/15 text-dc-ink"
                  : "border-dc-control bg-dc-surface text-dc-muted hover:text-dc-ink"
              }`}
            >
              {sku.label}
            </button>
          ))}
        </div>
      </div>

      {!apiReady && (
        <div className="rounded-xl border border-dashed border-dc-control p-10 text-center text-sm text-dc-muted">
          Esperando a que despierte la API para ejecutar la inferencia LightGBM + TreeSHAP en
          vivo…
        </div>
      )}

      {apiReady && forecastError && (
        <div className="rounded-xl border border-dc-danger/40 bg-dc-danger/10 p-4 text-sm text-dc-ink">
          <p>{forecastError}</p>
          <button
            type="button"
            onClick={() => void loadForecast()}
            className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-dc-control bg-dc-raised px-3 py-1 text-xs font-medium text-dc-ink transition hover:border-dc-indigo"
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
            Reintentar previsión
          </button>
        </div>
      )}

      {apiReady && forecastLoading && !forecastSeries && (
        <div className="flex items-center justify-center gap-3 rounded-xl border border-dc-line bg-dc-surface p-12 text-sm text-dc-muted">
          <Loader2 aria-hidden="true" className="h-5 w-5 animate-spin text-dc-indigo" />
          Calculando previsión y cuantiles CQR para{" "}
          <span className="font-mono font-semibold text-dc-ink">{itemLabel}</span>…
        </div>
      )}

      {apiReady && forecastSeries && (
        <>
          {forecastSeries.warning && (
            <div className="flex items-start gap-3 rounded-xl border border-dc-amber/40 bg-dc-amber/10 p-4 text-sm text-dc-ink">
              <AlertTriangle
                aria-hidden="true"
                className="mt-0.5 h-5 w-5 shrink-0 text-dc-amber"
              />
              <div>
                <p className="font-semibold">Alerta de serie sin ventas recientes</p>
                <p className="mt-0.5 text-xs text-dc-muted">{forecastSeries.warning}</p>
              </div>
            </div>
          )}

          {/* KPIs del SKU */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              title="Σ Previsión media (28d)"
              value={`${formatEs(totalMean, 1)} uds`}
              subtitle={`Media diaria: ${formatEs(totalMean / 28, 2)} uds/día`}
              icon={<TrendingUp aria-hidden="true" className="h-4 w-4" />}
            />
            <KpiCard
              title="Σ Pedido recomendado (28d)"
              value={`${formatEs(totalOrder, 0)} uds`}
              badge={safetyBufferPct >= 0 ? `+${formatPct(safetyBufferPct, 0)}` : undefined}
              badgeTone="emerald"
              subtitle="Política de coste mínimo τ* + CQR"
              icon={<Package aria-hidden="true" className="h-4 w-4" />}
            />
            <KpiCard
              title="Cuantil de pedido τ*"
              value={formatEs(forecastSeries.tau, 3)}
              badge={forecastSeries.cat_id}
              badgeTone="indigo"
              subtitle={`Intervalo conformal: ${formatPct(intervalLevel * 100, 0)}`}
              icon={<Target aria-hidden="true" className="h-4 w-4" />}
            />
            <KpiCard
              title="Días desde última venta"
              value={formatDaysSinceLastSale(forecastSeries.days_since_last_sale)}
              badge={
                forecastSeries.days_since_last_sale === null
                  ? "Sin ventas"
                  : forecastSeries.warning
                    ? "Alerta ≥28d"
                    : "Activa"
              }
              badgeTone={
                forecastSeries.days_since_last_sale === null
                  ? "slate"
                  : forecastSeries.warning
                    ? "amber"
                    : "emerald"
              }
              subtitle="Medido en el origen de previsión"
              icon={<Calendar aria-hidden="true" className="h-4 w-4" />}
            />
          </div>

          {/* Gráfico de previsión */}
          <div className="rounded-xl border border-dc-line bg-dc-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-dc-ink">
                  Serie temporal y previsión a 28 días ·{" "}
                  <span className="font-mono text-dc-indigo">{forecastSeries.item_id}</span>
                </h2>
                <p className="mt-0.5 text-xs text-dc-muted">
                  Historia reciente (56d), media LightGBM, banda conformal 80 % y pedido diario
                  redondeado.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setShowHistory((v) => !v)}
                  aria-pressed={showHistory}
                  className={`min-h-8 rounded-lg border px-2.5 py-1 font-medium transition ${
                    showHistory
                      ? "border-dc-cyan/50 bg-dc-cyan/15 text-dc-cyan-text"
                      : "border-dc-control text-dc-muted"
                  }`}
                >
                  Historia 56d
                </button>
                <button
                  type="button"
                  onClick={() => setShowOrder((v) => !v)}
                  aria-pressed={showOrder}
                  className={`min-h-8 rounded-lg border px-2.5 py-1 font-medium transition ${
                    showOrder
                      ? "border-dc-indigo/60 bg-dc-indigo/15 text-dc-ink"
                      : "border-dc-control text-dc-muted"
                  }`}
                >
                  Pedido τ*
                </button>
              </div>
            </div>

            <figure
              className="mt-4 h-80"
              aria-label="Gráfica de líneas y áreas: historia reciente de ventas, previsión media a 28 días, banda conformal del 80 % y pedido diario recomendado."
            >
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  accessibilityLayer
                  data={chartData}
                  margin={{ top: 10, right: 16, left: -10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: THEME.muted }}
                    minTickGap={22}
                  />
                  <YAxis tick={{ fontSize: 11, fill: THEME.muted }} />
                  <Tooltip
                    contentStyle={TOOLTIP_STYLE}
                    formatter={(value: unknown, name: string) => {
                      if (name === "band" && Array.isArray(value)) {
                        return [
                          `${formatEs(Number(value[0]), 2)} – ${formatEs(Number(value[1]), 2)}`,
                          "Banda 80 %",
                        ];
                      }
                      const labels: Record<string, string> = {
                        sales: "Ventas reales",
                        mean: "Previsión (media)",
                        order_qty: "Pedido τ*",
                      };
                      return [formatEs(Number(value), 2), labels[name] || name];
                    }}
                  />
                  {originLabel && (
                    <ReferenceLine
                      x={originLabel}
                      stroke={THEME.neutral}
                      strokeDasharray="4 4"
                      label={{
                        value: "Origen",
                        position: "top",
                        fill: THEME.muted,
                        fontSize: 11,
                      }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="band"
                    stroke="none"
                    fill={THEME.indigo}
                    fillOpacity={0.2}
                    isAnimationActive={false}
                  />
                  {showOrder && (
                    <Bar
                      dataKey="order_qty"
                      fill={THEME.cyan}
                      fillOpacity={0.55}
                      radius={[4, 4, 0, 0]}
                      barSize={10}
                    />
                  )}
                  {showHistory && (
                    <Line
                      type="monotone"
                      dataKey="sales"
                      stroke={THEME.cyanText}
                      strokeWidth={2}
                      dot={false}
                    />
                  )}
                  <Line
                    type="monotone"
                    dataKey="mean"
                    stroke={THEME.indigo}
                    strokeWidth={2.5}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </figure>
          </div>
        </>
      )}

      {/* Explicabilidad SHAP (estado independiente de /forecast) */}
      {apiReady && explainLoading && !explanation && (
        <div className="flex items-center justify-center gap-3 rounded-xl border border-dc-line bg-dc-surface p-8 text-sm text-dc-muted">
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin text-dc-indigo" />
          Calculando TreeSHAP para{" "}
          <span className="font-mono font-semibold text-dc-ink">{itemLabel}</span>…
        </div>
      )}

      {apiReady && explainError && !explanation && (
        <div className="rounded-xl border border-dc-danger/40 bg-dc-danger/10 p-4 text-sm text-dc-ink">
          <p>{explainError}</p>
          <button
            type="button"
            onClick={() => void loadExplanation()}
            className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-dc-control bg-dc-raised px-3 py-1 text-xs font-medium text-dc-ink transition hover:border-dc-indigo"
          >
            <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
            Reintentar explicación
          </button>
        </div>
      )}

      {apiReady && explanation && (
        <div className="rounded-xl border border-dc-line bg-dc-surface p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-dc-ink">
                <Sparkles aria-hidden="true" className="h-4 w-4 text-dc-indigo" />
                Explicabilidad TreeSHAP (escala log · factor ×exp(φ))
              </h2>
              <p className="mt-0.5 text-xs text-dc-muted">
                Índigo empuja la previsión al alza (&gt;×1,00); cian la empuja a la baja
                (&lt;×1,00). Valor base:{" "}
                <span className="font-mono">
                  exp({formatEs(explanation.base_value, 3)}) ={" "}
                  {formatEs(Math.exp(explanation.base_value), 2)} uds/día
                </span>
                .
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-dc-line bg-dc-bg p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setShapMode("summary")}
                  aria-pressed={shapMode === "summary"}
                  className={`min-h-7 rounded-md px-3 py-1 font-medium transition ${
                    shapMode === "summary"
                      ? "bg-dc-raised text-dc-ink"
                      : "text-dc-muted hover:text-dc-ink"
                  }`}
                >
                  Resumen 28d
                </button>
                <button
                  type="button"
                  onClick={() => setShapMode("daily")}
                  aria-pressed={shapMode === "daily"}
                  className={`min-h-7 rounded-md px-3 py-1 font-medium transition ${
                    shapMode === "daily"
                      ? "bg-dc-raised text-dc-ink"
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
                  className="min-h-8 rounded-lg border border-dc-control bg-dc-bg px-2.5 py-1 font-mono text-xs text-dc-ink"
                >
                  {explanation.daily.map((d, idx) => (
                    <option key={d.date} value={idx}>
                      h={d.h} · {d.date} (ŷ={formatEs(Math.exp(d.raw_score), 2)})
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <figure
            className="mt-4 h-80"
            aria-label="Gráfica de barras horizontales con las variables que más pesan en la previsión: índigo sube la previsión y cian la baja."
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={shapChartData}
                layout="vertical"
                margin={{ top: 5, right: 24, left: 20, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis type="number" tick={{ fontSize: 11, fill: THEME.muted }} />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={220}
                  tick={{ fontSize: 11, fill: THEME.ink }}
                />
                <ReferenceLine x={0} stroke={THEME.control} />
                <Tooltip
                  cursor={{ fill: "rgba(124,140,255,0.08)" }}
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value: number) => [
                    `φ = ${formatEs(value, 4)} (×${formatEs(Math.exp(value), 2)})`,
                    "Contribución",
                  ]}
                />
                <Bar dataKey="phi" radius={[4, 4, 4, 4]}>
                  {shapChartData.map((entry) => (
                    <Cell
                      key={entry.feature}
                      fill={entry.phi >= 0 ? THEME.indigo : THEME.cyan}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </figure>
          <details className="mt-3 text-xs text-dc-muted">
            <summary className="cursor-pointer font-medium text-dc-ink">
              Ver valores de la gráfica
            </summary>
            <ul className="mt-2 space-y-1 font-mono">
              {shapChartData.map((row) => (
                <li key={row.feature}>
                  {row.name}: φ = {formatEs(row.phi, 4)}
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </div>
  );
}
