import { useEffect, useRef } from "react";
import { AlertTriangle, ArrowRight, Loader2, RefreshCw, X } from "lucide-react";
import {
  CATEGORY_COLORS,
  featureLabel,
  formatDaysSinceLastSale,
  formatEs,
} from "../lib/format";
import { forecastTotals, sparklineMax } from "../lib/productList";
import { formatFactor, formatUnits } from "../lib/shapView";
import { THEME } from "../lib/theme";
import type {
  ExplainResponse,
  ForecastSeriesItem,
  SeriesListItem,
} from "../types/api";

interface MiniSparklineProps {
  series: ForecastSeriesItem;
  width?: number;
  height?: number;
  className?: string;
}

/** Minigráfica accesible de 56 días de venta real y 28 días de previsión media. */
export function MiniSparkline({
  series,
  width = 88,
  height = 28,
  className = "",
}: MiniSparklineProps) {
  const history = series.history ?? [];
  const forecast = series.forecast;
  const totalCount = history.length + forecast.length;

  if (totalCount === 0) {
    return (
      <span className="text-xs text-dc-muted" aria-label="Sin datos de evolución">
        n/d
      </span>
    );
  }

  const safeMax = sparklineMax(series);
  const padY = 2;
  const drawH = Math.max(1, height - padY * 2);
  const denom = Math.max(1, totalCount - 1);

  const toX = (idx: number) => (idx / denom) * width;
  const toY = (val: number) => padY + drawH - (Math.max(0, val) / safeMax) * drawH;

  const historyPath = history
    .map((h, i) => `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(h.sales).toFixed(1)}`)
    .join(" ");

  const forecastStartIdx = history.length > 0 ? history.length - 1 : 0;
  const forecastPoints: string[] = [];
  if (history.length > 0 && forecast.length > 0) {
    const lastHist = history[history.length - 1];
    forecastPoints.push(
      `M${toX(forecastStartIdx).toFixed(1)},${toY(lastHist.sales).toFixed(1)}`,
    );
  }
  forecast.forEach((f, i) => {
    const idx = history.length + i;
    const cmd = forecastPoints.length === 0 ? "M" : "L";
    forecastPoints.push(`${cmd}${toX(idx).toFixed(1)},${toY(f.mean).toFixed(1)}`);
  });
  const forecastPath = forecastPoints.join(" ");

  const originX = history.length > 0 ? toX(history.length - 1) : null;
  const totals = forecastTotals(series);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Evolución de ${series.item_id}: ${history.length} días de ventas y ${forecast.length} días previstos (${formatUnits(totals.mean)})`}
      className={`block shrink-0 overflow-visible ${className}`}
    >
      {originX !== null && (
        <line
          x1={originX.toFixed(1)}
          y1={0}
          x2={originX.toFixed(1)}
          y2={height}
          stroke={THEME.control}
          strokeWidth={1}
          strokeDasharray="2 2"
        />
      )}
      {historyPath && (
        <path
          d={historyPath}
          fill="none"
          stroke={THEME.muted}
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
      {forecastPath && (
        <path
          d={forecastPath}
          fill="none"
          stroke={THEME.indigo}
          strokeWidth={1.75}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}

interface ProductPanelProps {
  product: SeriesListItem;
  forecast: ForecastSeriesItem | null;
  forecastLoading: boolean;
  forecastError: string | null;
  onRetryForecast: () => void;
  explanation: ExplainResponse | null;
  explainLoading: boolean;
  explainError: string | null;
  onRetryExplain: () => void;
  onClose: () => void;
  onOpenDetail: () => void;
}

export function ProductPanel({
  product,
  forecast,
  forecastLoading,
  forecastError,
  onRetryForecast,
  explanation,
  explainLoading,
  explainError,
  onRetryExplain,
  onClose,
  onOpenDetail,
}: ProductPanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const forecastTitleRef = useRef<HTMLHeadingElement>(null);
  const shapTitleRef = useRef<HTMLHeadingElement>(null);

  // Al abrir el panel o cambiar de producto, el foco pasa al título (no modal).
  // Por debajo de 1280 px el panel va encima de la tabla: se desplaza para verse desde su título.
  useEffect(() => {
    const isStacked = window.matchMedia("(max-width: 1279px)").matches;
    if (isStacked) {
      panelRef.current?.scrollIntoView({ block: "start", behavior: "auto" });
    }
    headingRef.current?.focus({ preventScroll: true });
  }, [product.id]);

  // Escape cierra el panel y devuelve el foco al llamador (gestión en ProductExplorerView).
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const warningText = forecast?.warning ?? product.warning;
  const daysSinceLastSale = forecast?.days_since_last_sale ?? product.days_since_last_sale;
  const totals = forecast ? forecastTotals(forecast) : null;
  const topShap = explanation ? explanation.summary.slice(0, 5) : [];
  const maxAbsShap = topShap.reduce((max, row) => Math.max(max, Math.abs(row.mean_shap)), 0) || 1;
  const catColor = CATEGORY_COLORS[product.cat_id] || THEME.indigo;

  return (
    <aside
      ref={panelRef}
      aria-label={`Inspección de ${product.item_id}`}
      className="min-w-0 rounded-xl border border-dc-line bg-dc-surface p-4 sm:p-4.5"
    >
      {/* Cabecera */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="truncate font-display text-base font-semibold tracking-[-0.01em] text-dc-ink focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dc-indigo"
          >
            {product.item_id}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-dc-muted">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-[2px]"
                style={{ backgroundColor: catColor }}
              />
              {product.cat_id}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={
                warningText ? "font-medium text-dc-amber tabular-nums" : "tabular-nums"
              }
            >
              {formatDaysSinceLastSale(daysSinceLastSale)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label={`Cerrar panel de ${product.item_id}`}
          className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center rounded-lg border border-dc-control bg-dc-raised text-dc-ink transition hover:border-dc-indigo"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>

      {/* Aviso de la API */}
      {warningText && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-dc-amber/40 bg-dc-amber/10 px-3 py-2 text-xs leading-relaxed text-dc-ink">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dc-amber" />
          <p>{warningText}</p>
        </div>
      )}

      {/* Estado de la carga para lectores de pantalla (los errores van con role="alert") */}
      <p role="status" className="sr-only">
        {forecastLoading || explainLoading
          ? "Cargando previsión y explicación…"
          : forecast && explanation
            ? "Previsión y explicación cargadas."
            : ""}
      </p>

      {/* Bloque de previsión */}
      <section aria-labelledby="panel-prevision-titulo" className="mt-4 border-t border-dc-line pt-3.5">
        <h3
          id="panel-prevision-titulo"
          ref={forecastTitleRef}
          tabIndex={-1}
          className="text-xs font-medium text-dc-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dc-indigo"
        >
          Previsión a 28 días
        </h3>

        {forecastLoading && !forecast && (
          <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-dashed border-dc-line px-3 py-4 text-xs text-dc-muted">
            <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin text-dc-indigo" />
            Cargando previsión…
          </div>
        )}

        {forecastError && !forecast && (
          <div
            role="alert"
            className="mt-2.5 rounded-lg border border-dc-danger/40 bg-dc-danger/10 p-3 text-xs text-dc-ink"
          >
            <p>{forecastError}</p>
            <button
              type="button"
              onClick={() => {
                forecastTitleRef.current?.focus({ preventScroll: true });
                onRetryForecast();
              }}
              className="mt-2 inline-flex min-h-7 items-center gap-1.5 rounded-md border border-dc-control bg-dc-raised px-2.5 py-1 text-xs font-medium text-dc-ink transition hover:border-dc-indigo"
            >
              <RefreshCw aria-hidden="true" className="h-3 w-3" />
              Reintentar
            </button>
          </div>
        )}

        {forecast && totals && (
          <div className="mt-2.5 space-y-3">
            <div className="rounded-lg border border-dc-line bg-dc-bg p-2.5">
              <MiniSparkline series={forecast} width={280} height={64} className="h-16 w-full" />
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-dc-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-1.5 w-3 rounded-full bg-dc-muted" />
                  Ventas 56 días
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-1.5 w-3 rounded-full bg-dc-indigo" />
                  Previsto 28 días
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-dc-line bg-dc-raised px-3 py-2">
                <span className="block text-[11px] text-dc-muted">Previsto 28 días</span>
                <span className="mt-0.5 block font-display text-base font-semibold text-dc-ink tabular-nums">
                  {formatUnits(totals.mean)}
                </span>
              </div>
              <div className="rounded-lg border border-dc-line bg-dc-raised px-3 py-2">
                <span className="block text-[11px] text-dc-muted">Pedido 28 días</span>
                <span className="mt-0.5 block font-display text-base font-semibold text-dc-ink tabular-nums">
                  {formatEs(totals.order, 0)} uds
                </span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Bloque SHAP */}
      <section aria-labelledby="panel-shap-titulo" className="mt-4 border-t border-dc-line pt-3.5">
        <h3
          id="panel-shap-titulo"
          ref={shapTitleRef}
          tabIndex={-1}
          className="text-xs font-medium text-dc-muted focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dc-indigo"
        >
          Qué pesa en esta previsión
        </h3>
        <p className="mt-0.5 text-[11px] leading-relaxed text-dc-muted">
          SHAP mide cuánto sube o baja la previsión cada variable. ×2 la duplica; ×0,5 la reduce a
          la mitad.
        </p>

        {explainLoading && !explanation && (
          <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-dashed border-dc-line px-3 py-4 text-xs text-dc-muted">
            <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin text-dc-indigo" />
            Calculando variables con más peso…
          </div>
        )}

        {explainError && !explanation && (
          <div
            role="alert"
            className="mt-2.5 rounded-lg border border-dc-danger/40 bg-dc-danger/10 p-3 text-xs text-dc-ink"
          >
            <p>{explainError}</p>
            <button
              type="button"
              onClick={() => {
                shapTitleRef.current?.focus({ preventScroll: true });
                onRetryExplain();
              }}
              className="mt-2 inline-flex min-h-7 items-center gap-1.5 rounded-md border border-dc-control bg-dc-raised px-2.5 py-1 text-xs font-medium text-dc-ink transition hover:border-dc-indigo"
            >
              <RefreshCw aria-hidden="true" className="h-3 w-3" />
              Reintentar
            </button>
          </div>
        )}

        {explanation && topShap.length > 0 && (
          <ul className="mt-2.5 space-y-2.5">
            {topShap.map((row) => {
              const formattedFactor = formatFactor(row.factor);
              const isNeutral = formattedFactor === "×1,00";
              const isUp = !isNeutral && row.mean_shap > 0;
              const barPct = Math.max(4, (Math.abs(row.mean_shap) / maxAbsShap) * 100);
              const directionLabel = isNeutral ? "Neutro" : isUp ? "Sube" : "Baja";
              const textTone = isNeutral
                ? "text-dc-muted"
                : isUp
                  ? "text-dc-indigo"
                  : "text-dc-cyan-text";
              const barTone = isNeutral
                ? "bg-dc-muted/60"
                : isUp
                  ? "bg-dc-indigo"
                  : "bg-dc-cyan";
              return (
                <li key={row.feature} className="text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-dc-ink">
                      {featureLabel(row.feature)}
                    </span>
                    <span className={`shrink-0 font-medium tabular-nums ${textTone}`}>
                      {directionLabel} {formattedFactor}
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-dc-raised"
                  >
                    <div
                      className={`h-full rounded-full ${barTone}`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Acción principal */}
      <div className="mt-4 border-t border-dc-line pt-3.5">
        <button
          type="button"
          onClick={onOpenDetail}
          className="inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-lg bg-dc-accent px-3 py-2 text-xs font-semibold text-white transition hover:brightness-110"
        >
          Ver detalle completo
          <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </div>
    </aside>
  );
}
