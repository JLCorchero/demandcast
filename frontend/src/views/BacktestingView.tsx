import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, HelpCircle } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { costRows, forestRows, forestScale } from "../lib/backtesting";
import type { ForestRow, WindowKey } from "../lib/backtesting";
import { formatEs, formatEuros, formatPct, modelLabel, TOOLTIP_STYLE } from "../lib/format";
import { THEME } from "../lib/theme";
import type { BacktestSummary } from "../types/api";

interface BacktestingViewProps {
  summary: BacktestSummary;
}

const WINDOW_OPTIONS: Array<{ key: WindowKey; label: string }> = [
  { key: "mean", label: "Media de 4" },
  { key: "W1", label: "W1" },
  { key: "W2", label: "W2" },
  { key: "W3", label: "W3" },
  { key: "W4", label: "W4" },
];

type MarkerKind = "circle" | "square" | "triangle" | "ring" | "diamond";

interface LineStyle {
  stroke: string;
  dash: string;
  width: number;
  marker: MarkerKind;
}

const MODEL_LINE_STYLES: Record<string, LineStyle> = {
  lightgbm_direct: { stroke: THEME.indigo, dash: "", width: 3, marker: "circle" },
  lightgbm_lag28: { stroke: THEME.cyan, dash: "6 3", width: 2, marker: "square" },
  moving_average_28: { stroke: THEME.neutral, dash: "2 3", width: 2, marker: "triangle" },
  seasonal_naive_7: { stroke: THEME.ink, dash: "8 3 2 3", width: 1.75, marker: "ring" },
  naive: { stroke: THEME.danger, dash: "4 4", width: 1.75, marker: "diamond" },
};

const FALLBACK_LINE_STYLE: LineStyle = {
  stroke: THEME.neutral,
  dash: "",
  width: 1.75,
  marker: "circle",
};

function displayModelName(modelKey: string): string {
  if (modelKey === "lightgbm_direct") return "LightGBM directo (pedir la media)";
  return modelLabel(modelKey);
}

function renderMarkerShape(
  marker: MarkerKind,
  cx: number,
  cy: number,
  stroke: string,
  size: number,
  key?: string
) {
  switch (marker) {
    case "circle":
      return (
        <circle
          key={key}
          cx={cx}
          cy={cy}
          r={size}
          fill={stroke}
          stroke={THEME.surface}
          strokeWidth={1.5}
        />
      );
    case "square":
      return (
        <rect
          key={key}
          x={cx - size + 0.5}
          y={cy - size + 0.5}
          width={(size - 0.5) * 2}
          height={(size - 0.5) * 2}
          fill={stroke}
          stroke={THEME.surface}
          strokeWidth={1.5}
        />
      );
    case "triangle":
      return (
        <polygon
          key={key}
          points={`${cx},${cy - size} ${cx + size},${cy + size} ${cx - size},${cy + size}`}
          fill={stroke}
          stroke={THEME.surface}
          strokeWidth={1.25}
        />
      );
    case "ring":
      return (
        <circle
          key={key}
          cx={cx}
          cy={cy}
          r={size}
          fill={THEME.surface}
          stroke={stroke}
          strokeWidth={2}
        />
      );
    case "diamond":
      return (
        <polygon
          key={key}
          points={`${cx},${cy - size} ${cx + size},${cy} ${cx},${cy + size} ${cx - size},${cy}`}
          fill={stroke}
          stroke={THEME.surface}
          strokeWidth={1.25}
        />
      );
  }
}

function computeLeaderSentence(summary: BacktestSummary): string {
  const counts = new Map<string, number>();
  for (const w of summary.windows) {
    let bestModel: string | null = null;
    let bestWape = Number.POSITIVE_INFINITY;
    for (const m of summary.models) {
      if (m.wape[w] < bestWape) {
        bestWape = m.wape[w];
        bestModel = m.model;
      }
    }
    if (bestModel) {
      counts.set(bestModel, (counts.get(bestModel) ?? 0) + 1);
    }
  }
  const total = summary.windows.length;
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (sorted.length === 0) return "";
  const [topModel, topWins] = sorted[0];
  if (topWins === total) {
    return `${modelLabel(topModel)} lidera en las ${total} ventanas.`;
  }
  return `${modelLabel(topModel)} lidera en ${topWins} de ${total} ventanas.`;
}

function formatAxisBound(value: number, metric: "eur" | "wape"): string {
  if (metric === "eur") return `${formatEs(value, 0)}\u00a0€`;
  return formatEs(value, 3);
}

function verdictStyle(verdict: ForestRow["verdict"]): {
  badgeClass: string;
  barClass: string;
  dotClass: string;
  icon: "mejora" | "empeora" | "inconcluyente";
} {
  if (verdict === "Mejora") {
    return {
      badgeClass: "border-dc-cyan/30 bg-dc-cyan/15 text-dc-cyan-text",
      barClass: "bg-dc-cyan/60",
      dotClass: "bg-dc-cyan",
      icon: "mejora",
    };
  }
  if (verdict === "Empeora") {
    return {
      badgeClass: "border-dc-danger/30 bg-dc-danger/15 text-dc-danger",
      barClass: "bg-dc-danger/60",
      dotClass: "bg-dc-danger",
      icon: "empeora",
    };
  }
  return {
    badgeClass: "border-dc-control bg-dc-neutral/15 text-dc-neutral",
    barClass: "bg-dc-neutral/60",
    dotClass: "bg-dc-neutral",
    icon: "inconcluyente",
  };
}

interface ForestPanelProps {
  title: string;
  sense: string;
  metric: "eur" | "wape";
  rows: ForestRow[];
}

function ForestPanel({ title, sense, metric, rows }: ForestPanelProps) {
  const scale = useMemo(() => forestScale(rows), [rows]);
  const zeroPct = scale.toPct(0);

  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-dc-line bg-dc-surface p-3.5 sm:p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="font-display text-sm font-semibold text-dc-ink">{title}</h3>
        <span className="text-xs text-dc-muted">{sense}</span>
      </div>

      {/* Eje común visible arriba (0) y abajo (extremos), sin solapes a 320 px */}
      <div className="mt-3 space-y-3">
        {rows.map((row) => {
          const style = verdictStyle(row.verdict);
          const lowPct = scale.toPct(row.low);
          const highPct = scale.toPct(row.high);
          const barLeft = Math.min(lowPct, highPct);
          const barWidth = Math.max(1.5, Math.abs(highPct - lowPct));
          const pointPct = scale.toPct(row.point);

          return (
            <div
              key={row.key}
              className="rounded-lg border border-dc-line bg-dc-raised/60 p-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-dc-ink">
                    {row.first} frente a {row.second}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-dc-muted tabular-nums">
                    {metric === "eur"
                      ? `Diferencia ${formatEuros(row.point)} · IC 95\u00a0%: [${formatEuros(row.low)}; ${formatEuros(row.high)}]`
                      : `Diferencia ${formatEs(row.point, 4)} · IC 95\u00a0%: [${formatEs(row.low, 4)}; ${formatEs(row.high, 4)}]`}
                  </p>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${style.badgeClass}`}
                >
                  {style.icon === "mejora" && (
                    <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                  )}
                  {style.icon === "empeora" && (
                    <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />
                  )}
                  {style.icon === "inconcluyente" && (
                    <HelpCircle aria-hidden="true" className="h-3.5 w-3.5" />
                  )}
                  {row.verdict}
                </span>
              </div>

              <div className="mt-2.5">
                <div className="relative h-4 text-[10.5px] font-semibold text-dc-ink tabular-nums">
                  <span
                    className="absolute bottom-0 -translate-x-1/2"
                    style={{ left: `${zeroPct}%` }}
                  >
                    0
                  </span>
                </div>
                <div
                  className="relative h-6 rounded bg-dc-bg/60"
                  role="img"
                  aria-label={`${row.first} frente a ${row.second}: ${
                    metric === "eur"
                      ? `${formatEuros(row.point)}, intervalo de ${formatEuros(row.low)} a ${formatEuros(row.high)}`
                      : `${formatEs(row.point, 4)}, intervalo de ${formatEs(row.low, 4)} a ${formatEs(row.high, 4)}`
                  }, veredicto ${row.verdict}.`}
                >
                  {/* Eje horizontal */}
                  <div className="absolute top-1/2 right-0 left-0 h-px -translate-y-1/2 bg-dc-line" />
                  {/* Línea del 0 claramente más visible que la rejilla */}
                  <div
                    className="absolute top-0 bottom-0 w-[2px] -translate-x-1/2 bg-dc-ink/75"
                    style={{ left: `${zeroPct}%` }}
                  />
                  {/* Intervalo IC 95 % */}
                  <div
                    className={`absolute top-1/2 h-3 -translate-y-1/2 rounded-[2px] sm:h-2 sm:rounded-full ${style.barClass}`}
                    style={{ left: `${barLeft}%`, width: `${barWidth}%` }}
                  />
                  {/* Estimación puntual */}
                  <div
                    className={`absolute top-1/2 h-4 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full border-dc-surface sm:h-3 sm:w-3 sm:border-2 ${style.dotClass}`}
                    style={{ left: `${pointPct}%` }}
                  />
                </div>
                <div className="mt-1 flex justify-between gap-2 text-[10.5px] text-dc-muted tabular-nums">
                  <span>{formatAxisBound(scale.domain[0], metric)}</span>
                  <span>{formatAxisBound(scale.domain[1], metric)}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function BacktestingView({ summary }: BacktestingViewProps) {
  const [selectedWindow, setSelectedWindow] = useState<WindowKey>("mean");

  const sortedModels = useMemo(
    () =>
      [...summary.models].sort(
        (a, b) => a.wape[selectedWindow] - b.wape[selectedWindow]
      ),
    [summary, selectedWindow]
  );

  const costData = useMemo(
    () => costRows(summary, selectedWindow),
    [summary, selectedWindow]
  );

  const hasUnsplit = useMemo(
    () => costData.some((row) => row.split === null),
    [costData]
  );

  // Marcas del eje del WAPE cada 0,1, con todos los puntos dentro.
  const wapeTicks = useMemo(() => {
    const values = summary.models.flatMap((m) => summary.windows.map((w) => m.wape[w]));
    const first = Math.floor(Math.min(...values) * 10);
    const last = Math.max(Math.ceil(Math.max(...values) * 10), first + 1);
    return Array.from({ length: last - first + 1 }, (_, i) => (first + i) / 10);
  }, [summary]);

  const maxCost = useMemo(
    () => Math.max(...costData.map((row) => row.cost), 1),
    [costData]
  );

  const windowEvolutionData = useMemo(() => {
    return summary.windows.map((w) => {
      const point: Record<string, string | number> = { window: w };
      for (const m of summary.models) {
        point[m.model] = Number(m.wape[w].toFixed(3));
      }
      return point;
    });
  }, [summary]);

  const leaderSentence = useMemo(() => computeLeaderSentence(summary), [summary]);
  const eurForest = useMemo(() => forestRows(summary, "eur"), [summary]);
  const wapeForest = useMemo(() => forestRows(summary, "wape"), [summary]);
  const assumptions = useMemo(
    () => Object.entries(summary.order_policy_sweep.assumptions),
    [summary]
  );

  // Ejemplo de lectura del WAPE con el mejor modelo de la ventana elegida.
  const bestWape = sortedModels[0]?.wape[selectedWindow];
  const wapeExample = `${formatEs(bestWape, 3)} = ${formatPct(bestWape === undefined ? null : bestWape * 100, 1)}`;

  const windowLabel =
    selectedWindow === "mean" ? "Media de las 4 ventanas" : `Ventana ${selectedWindow}`;

  return (
    <div className="min-w-0 space-y-4">
      {/* Cabecera */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-dc-ink">
            Backtesting W1–W4
          </h1>
          <p className="mt-1 text-[13px] text-dc-muted">
            Probamos cada modelo en 4 periodos pasados de 28 días, sin que vea el futuro.
          </p>
        </div>

        <div
          role="group"
          aria-label="Seleccionar ventana de backtesting"
          className="inline-flex max-w-full flex-wrap gap-1 rounded-lg border border-dc-control bg-dc-bg p-1"
        >
          {WINDOW_OPTIONS.map((opt) => {
            const active = selectedWindow === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedWindow(opt.key)}
                className={`min-h-8 min-w-8 rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition ${
                  active
                    ? "bg-dc-accent text-white"
                    : "text-dc-muted hover:text-dc-ink"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tabla comparativa de modelos */}
      <section
        aria-labelledby="titulo-comparativa"
        className="min-w-0 rounded-xl border border-dc-line bg-dc-surface p-3.5 sm:p-4.5"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2
            id="titulo-comparativa"
            className="font-display text-[15px] font-semibold text-dc-ink"
          >
            Comparativa de modelos ({windowLabel})
          </h2>
          <span className="text-xs text-dc-muted">
            Ordenados por menor WAPE en la ventana elegida
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-dc-muted">
          WAPE: error total entre ventas totales ({wapeExample}) · MAE: error medio en unidades · RMSE:
          error que penaliza más los fallos grandes.
        </p>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12px] sm:text-[13px]">
            <thead>
              <tr className="border-b border-dc-line text-[11px] text-dc-muted sm:text-xs">
                <th className="py-2 pr-1.5 font-medium sm:pr-2">Modelo</th>
                <th className="px-1.5 py-2 text-right font-medium whitespace-nowrap sm:px-2">
                  WAPE
                </th>
                <th className="hidden px-2 py-2 text-right font-medium whitespace-nowrap sm:table-cell">
                  MAE
                </th>
                <th className="hidden px-2 py-2 text-right font-medium whitespace-nowrap sm:table-cell">
                  RMSE
                </th>
                <th className="py-2 pl-1.5 text-right font-medium whitespace-nowrap sm:pl-2">
                  <span className="sm:hidden">Coste</span>
                  <span className="hidden sm:inline">Coste (€/ventana)</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dc-line">
              {sortedModels.map((m, idx) => (
                <tr key={m.model} className="hover:bg-dc-raised/50">
                  <td className="py-2.5 pr-1.5 font-medium text-dc-ink sm:pr-2">
                    <span className="block sm:inline">{displayModelName(m.model)}</span>
                    {idx === 0 && (
                      <span className="mt-1 inline-flex rounded-full border border-dc-indigo/30 bg-dc-indigo/15 px-1.5 py-0.5 text-[10.5px] font-medium whitespace-nowrap text-dc-indigo sm:mt-0 sm:ml-2 sm:px-2 sm:text-[11px]">
                        Mejor WAPE
                      </span>
                    )}
                  </td>
                  <td className="px-1.5 py-2.5 text-right font-semibold whitespace-nowrap text-dc-ink tabular-nums sm:px-2">
                    {formatEs(m.wape[selectedWindow], 3)}
                  </td>
                  <td className="hidden px-2 py-2.5 text-right whitespace-nowrap text-dc-muted tabular-nums sm:table-cell">
                    {formatEs(m.mae[selectedWindow], 3)}
                  </td>
                  <td className="hidden px-2 py-2.5 text-right whitespace-nowrap text-dc-muted tabular-nums sm:table-cell">
                    {formatEs(m.rmse[selectedWindow], 3)}
                  </td>
                  <td className="py-2.5 pl-1.5 text-right whitespace-nowrap text-dc-ink tabular-nums sm:pl-2">
                    {formatEuros(m.cost_eur[selectedWindow])}
                  </td>
                </tr>
              ))}
              <tr className="bg-dc-cyan/10 font-semibold">
                <td className="py-2.5 pr-1.5 text-dc-cyan-text sm:pr-2">
                  <span className="block sm:inline">{modelLabel(summary.order_policy.model)}</span>
                  <span className="mt-1 inline-flex rounded-full border border-dc-cyan/30 bg-dc-cyan/15 px-1.5 py-0.5 text-[10.5px] font-medium text-dc-cyan-text sm:mt-0 sm:ml-2 sm:px-2 sm:text-[11px] sm:whitespace-nowrap">
                    −{formatPct(summary.order_policy.saving_vs_direct_pct, 1)} media de 4 ventanas
                  </span>
                </td>
                <td className="px-1.5 py-2.5 text-right text-[11px] font-normal whitespace-nowrap text-dc-muted sm:px-2 sm:text-xs">
                  No aplica
                </td>
                <td className="hidden px-2 py-2.5 text-right text-xs font-normal whitespace-nowrap text-dc-muted sm:table-cell">
                  No aplica
                </td>
                <td className="hidden px-2 py-2.5 text-right text-xs font-normal whitespace-nowrap text-dc-muted sm:table-cell">
                  No aplica
                </td>
                <td className="py-2.5 pl-1.5 text-right whitespace-nowrap text-dc-cyan-text tabular-nums sm:pl-2">
                  {formatEuros(summary.order_policy.cost_eur[selectedWindow])}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Fila media: barras de coste + evolución del WAPE */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Coste por ventana: rotura y sobrestock */}
        <section
          aria-labelledby="titulo-costes-ventana"
          className="flex min-w-0 flex-col rounded-xl border border-dc-line bg-dc-surface p-3.5 sm:p-4.5"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="titulo-costes-ventana"
              className="font-display text-[15px] font-semibold text-dc-ink"
            >
              Coste supuesto por ventana: rotura y sobrestock ({windowLabel})
            </h2>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-dc-muted">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-dc-indigo"
              />
              Rotura
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-dc-cyan"
              />
              Sobrestock
            </span>
            {hasUnsplit && (
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-dc-neutral"
                />
                Coste sin reparto
              </span>
            )}
          </div>

          {hasUnsplit && (
            <p className="mt-2 rounded-lg border border-dc-line bg-dc-raised px-3 py-2 text-xs text-dc-muted">
              El reparto entre rotura y sobrestock de estos modelos solo está disponible en la
              media.
            </p>
          )}

          <div className="mt-3 flex-1 space-y-3">
            {costData.map((row) => {
              const totalPct = (row.cost / maxCost) * 100;
              const stockoutPct = row.split ? (row.split.stockout / maxCost) * 100 : 0;
              const overstockPct = row.split ? (row.split.overstock / maxCost) * 100 : 0;

              return (
                <div key={row.model} className="min-w-0 text-xs">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                    <span
                      className={`font-medium ${
                        row.highlight ? "text-dc-cyan-text" : "text-dc-ink"
                      }`}
                    >
                      {displayModelName(row.model)}
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${
                        row.highlight ? "text-dc-cyan-text" : "text-dc-ink"
                      }`}
                    >
                      {formatEuros(row.cost)}
                    </span>
                  </div>

                  <div
                    className="mt-1 flex h-3 w-full overflow-hidden rounded-[3px] bg-dc-raised"
                    aria-hidden="true"
                  >
                    {row.split ? (
                      <>
                        <div
                          className="h-full shrink-0 bg-dc-indigo"
                          style={{ width: `${stockoutPct}%` }}
                        />
                        <div
                          className="ml-[2px] h-full shrink-0 bg-dc-cyan"
                          style={{ width: `max(0px, calc(${overstockPct}% - 2px))` }}
                        />
                      </>
                    ) : (
                      <div
                        className="h-full shrink-0 bg-dc-neutral"
                        style={{ width: `${totalPct}%` }}
                      />
                    )}
                  </div>

                  <p className="mt-0.5 text-[11px] text-dc-muted tabular-nums">
                    {row.split
                      ? `Rotura: ${formatEuros(row.split.stockout)} · Sobrestock: ${formatEuros(row.split.overstock)}`
                      : "Coste total sin reparto en esta ventana"}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex justify-between border-t border-dc-line pt-1.5 text-[10.5px] text-dc-muted tabular-nums">
            <span>0&nbsp;€</span>
            <span>{formatEs(Math.round(maxCost / 2000), 0)}&nbsp;k&nbsp;€</span>
            <span>{formatEs(Math.round(maxCost / 1000), 0)}&nbsp;k&nbsp;€</span>
          </div>
        </section>

        {/* Evolución del WAPE W1–W4 */}
        <section
          aria-labelledby="titulo-evolucion-wape"
          className="flex min-w-0 flex-col rounded-xl border border-dc-line bg-dc-surface p-3.5 sm:p-4.5"
        >
          <h2
            id="titulo-evolucion-wape"
            className="font-display text-[15px] font-semibold text-dc-ink"
          >
            Evolución del WAPE por ventana (W1–W4)
          </h2>
          <p className="mt-0.5 text-xs text-dc-muted">{leaderSentence}</p>

          <figure
            className="mt-3 h-64 w-full min-w-0 lg:h-[340px]"
            aria-label="Gráfica de líneas: evolución del WAPE de los 5 modelos entre las ventanas W1 y W4, diferenciados por trazo, marcador y color."
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                accessibilityLayer
                data={windowEvolutionData}
                margin={{ top: 10, right: 16, left: -4, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={THEME.line} />
                <XAxis
                  dataKey="window"
                  interval={0}
                  tick={{ fontSize: 12, fill: THEME.muted }}
                  stroke={THEME.control}
                />
                <YAxis
                  domain={[wapeTicks[0], wapeTicks[wapeTicks.length - 1]]}
                  ticks={wapeTicks}
                  interval={0}
                  width={48}
                  tick={{ fontSize: 11, fill: THEME.muted }}
                  stroke={THEME.control}
                  tickFormatter={(v) => formatEs(Number(v), 1)}
                />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  formatter={(value: number, name: string) => [
                    formatEs(value, 3),
                    modelLabel(name),
                  ]}
                />
                {summary.models.map((m) => {
                  const style = MODEL_LINE_STYLES[m.model] ?? FALLBACK_LINE_STYLE;
                  const size = m.model === "lightgbm_direct" ? 4.5 : 3.5;
                  return (
                    <Line
                      key={m.model}
                      type="linear"
                      dataKey={m.model}
                      stroke={style.stroke}
                      strokeWidth={style.width}
                      strokeDasharray={style.dash || undefined}
                      isAnimationActive={false}
                      dot={(props) => {
                        const { cx, cy, index } = props;
                        if (typeof cx !== "number" || typeof cy !== "number") return <g key={index} />;
                        return renderMarkerShape(
                          style.marker,
                          cx,
                          cy,
                          style.stroke,
                          size,
                          `${m.model}-${index}`
                        );
                      }}
                      activeDot={{ r: size + 1.5 }}
                    />
                  );
                })}
              </LineChart>
            </ResponsiveContainer>
          </figure>

          {/* Leyenda accesible: trazo + marcador + nombre */}
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-dc-line pt-2.5 text-xs text-dc-muted">
            {summary.models.map((m) => {
              const style = MODEL_LINE_STYLES[m.model] ?? FALLBACK_LINE_STYLE;
              return (
                <li key={m.model} className="inline-flex items-center gap-1.5">
                  <svg
                    width="24"
                    height="12"
                    viewBox="0 0 24 12"
                    aria-hidden="true"
                    className="shrink-0"
                  >
                    <line
                      x1="0"
                      y1="6"
                      x2="24"
                      y2="6"
                      stroke={style.stroke}
                      strokeWidth={style.width}
                      strokeDasharray={style.dash || undefined}
                    />
                    {renderMarkerShape(style.marker, 12, 6, style.stroke, 3.2)}
                  </svg>
                  <span
                    className={
                      m.model === "lightgbm_direct" ? "font-semibold text-dc-ink" : undefined
                    }
                  >
                    {modelLabel(m.model)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Forest Plot: dos paneles con escala común por métrica */}
      <section aria-labelledby="titulo-forest" className="min-w-0 space-y-3">
        <div>
          <h2
            id="titulo-forest"
            className="font-display text-[15px] font-semibold text-dc-ink"
          >
            ¿La mejora es clara o puede ser azar?
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-dc-muted">
            El intervalo de confianza (IC 95&nbsp;%) marca entre qué valores es probable que esté la
            diferencia. Si toca el 0, no se puede afirmar que haya mejora.
          </p>
          <p className="mt-0.5 text-[11.5px] text-dc-muted">
            Calculado con 10.000 repeticiones al azar sobre los mismos productos (bootstrap pareado).
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ForestPanel
            title="Diferencia en euros (€)"
            sense="A la derecha del 0, ahorra"
            metric="eur"
            rows={eurForest}
          />
          <ForestPanel
            title="Diferencia en WAPE"
            sense="A la izquierda del 0, se equivoca menos"
            metric="wape"
            rows={wapeForest}
          />
        </div>
      </section>

      {/* Tabla de costes supuestos por categoría */}
      <section
        aria-labelledby="titulo-costes-supuestos"
        className="min-w-0 rounded-xl border border-dc-line bg-dc-surface p-3.5 sm:p-4.5"
      >
        <h2
          id="titulo-costes-supuestos"
          className="font-display text-[15px] font-semibold text-dc-ink"
        >
          Costes supuestos por categoría
        </h2>
        <p className="mt-0.5 text-xs text-dc-muted">
          Porcentajes supuestos y documentados sobre el precio de venta usados para calcular la
          rotura, el sobrestock y el cuantil τ*.
        </p>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-left text-[12px] sm:text-[13px]">
            <thead>
              <tr className="border-b border-dc-line text-[11px] text-dc-muted sm:text-xs">
                <th className="py-2 pr-1 font-medium sm:pr-2">Categoría</th>
                <th className="px-1 py-2 text-right font-medium whitespace-nowrap sm:px-2">
                  Margen
                </th>
                <th className="px-1 py-2 text-right font-medium whitespace-nowrap sm:px-2">
                  <span className="sm:hidden" aria-hidden="true">
                    Sobr.
                  </span>
                  <span className="sr-only sm:not-sr-only">Sobrestock</span>
                </th>
                <th className="py-2 pl-1 text-right font-medium whitespace-nowrap sm:pl-2">τ*</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dc-line">
              {assumptions.map(([cat, a]) => (
                <tr key={cat}>
                  <td className="py-2 pr-1 font-medium text-dc-ink sm:pr-2">{cat}</td>
                  <td className="px-1 py-2 text-right whitespace-nowrap text-dc-muted tabular-nums sm:px-2">
                    {formatPct(a.stockout_margin * 100, 0)}
                  </td>
                  <td className="px-1 py-2 text-right whitespace-nowrap text-dc-muted tabular-nums sm:px-2">
                    {formatPct(a.overstock_rate * 100, 0)}
                  </td>
                  <td className="py-2 pl-1 text-right font-semibold whitespace-nowrap text-dc-ink tabular-nums sm:pl-2">
                    {formatEs(a.tau, 3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
