import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, RefreshCw, Search } from "lucide-react";
import type { ApiStatus } from "../lib/connection";
import {
  CATEGORY_COLORS,
  formatDaysSinceLastSale,
  formatEs,
  formatEuros,
  fullDate,
  formatPct,
} from "../lib/format";
import {
  costRatioRange,
  filterWarnings,
  interpolateSplit,
  policyView,
  savings,
} from "../lib/policyToggle";
import type { CostSplit, Policy } from "../lib/policyToggle";
import { THEME } from "../lib/theme";
import type { BacktestSummary, OverviewResponse } from "../types/api";

interface OverviewViewProps {
  overview: OverviewResponse | null;
  summary: BacktestSummary;
  apiStatus: ApiStatus;
  onSelectProduct: (itemId: string) => void;
  onRetry?: () => void;
}

// Respaldo sin API: valores copiados de `/overview` con los artefactos de `model_version` b7d1819-dirty.
const DEFAULT_CATEGORIES = [
  {
    cat_id: "FOODS",
    n_series: 1437,
    n_warnings: 25,
    tau: 0.75,
    stockout_margin: 0.3,
    overstock_rate: 0.1,
    avg_days_since_last_sale: 2.35,
  },
  {
    cat_id: "HOUSEHOLD",
    n_series: 1047,
    n_warnings: 22,
    tau: 0.921052631579,
    stockout_margin: 0.35,
    overstock_rate: 0.03,
    avg_days_since_last_sale: 3.25,
  },
  {
    cat_id: "HOBBIES",
    n_series: 565,
    n_warnings: 15,
    tau: 0.93023255814,
    stockout_margin: 0.4,
    overstock_rate: 0.03,
    avg_days_since_last_sale: 5.68,
  },
];

const ANIMATION_MS = 500;
const HATCH_TRACK_STYLE = {
  backgroundImage:
    "repeating-linear-gradient(-45deg, #161e2b, #161e2b 5px, #212b3b 5px, #212b3b 10px)",
};

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function sameSplit(a: CostSplit, b: CostSplit): boolean {
  return a.cost === b.cost && a.stockout === b.stockout && a.overstock === b.overstock;
}

export function OverviewView({
  overview,
  summary,
  apiStatus,
  onSelectProduct,
  onRetry,
}: OverviewViewProps) {
  const [policy, setPolicy] = useState<Policy>("optimal");
  const [catFilter, setCatFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [announcement, setAnnouncement] = useState("");

  const meanSplit = useMemo(() => policyView(summary, "mean"), [summary]);
  const optimalSplit = useMemo(() => policyView(summary, "optimal"), [summary]);
  const savingInfo = useMemo(() => savings(summary), [summary]);

  const targetSplit = policy === "optimal" ? optimalSplit : meanSplit;
  const targetCost = targetSplit.cost;
  const targetStockout = targetSplit.stockout;
  const targetOverstock = targetSplit.overstock;
  const [displaySplit, setDisplaySplit] = useState<CostSplit>(targetSplit);
  const displaySplitRef = useRef<CostSplit>(targetSplit);
  const prevPolicyRef = useRef<Policy>(policy);
  const prevTargetRef = useRef<CostSplit>(targetSplit);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const nextTarget: CostSplit = {
      cost: targetCost,
      stockout: targetStockout,
      overstock: targetOverstock,
    };
    const policyChanged = prevPolicyRef.current !== policy;
    const dataChanged = !sameSplit(prevTargetRef.current, nextTarget);

    prevPolicyRef.current = policy;
    prevTargetRef.current = nextTarget;

    if (!policyChanged) {
      if (!dataChanged) return;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      displaySplitRef.current = nextTarget;
      setDisplaySplit(nextTarget);
      return;
    }

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finalMessage = `Coste por ventana: ${formatEuros(nextTarget.cost)}. Rotura: ${formatEuros(nextTarget.stockout)}. Sobrestock: ${formatEuros(nextTarget.overstock)}.`;

    if (reducedMotion) {
      displaySplitRef.current = nextTarget;
      setDisplaySplit(nextTarget);
      setAnnouncement(finalMessage);
      return;
    }

    const from = displaySplitRef.current;
    const start = window.performance.now();

    const step = (now: number) => {
      const linearT = Math.min(1, (now - start) / ANIMATION_MS);
      const next = interpolateSplit(from, nextTarget, easeOutCubic(linearT));
      displaySplitRef.current = next;
      setDisplaySplit(next);
      if (linearT < 1) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        rafRef.current = null;
        setAnnouncement(finalMessage);
      }
    };

    rafRef.current = window.requestAnimationFrame(step);
  }, [policy, targetCost, targetStockout, targetOverstock]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const directModel = summary.models.find((m) => m.model === "lightgbm_direct");
  const movingAverage = summary.models.find((m) => m.model === "moving_average_28");
  const wapeGainPct =
    directModel && movingAverage
      ? (1 - directModel.wape.mean / movingAverage.wape.mean) * 100
      : null;

  const categories = overview?.categories ?? DEFAULT_CATEGORIES;
  const maxSkus = Math.max(...categories.map((c) => c.n_series), 1);
  const ratioRange = useMemo(() => costRatioRange(categories), [categories]);

  const totalProducts =
    overview?.n_series ?? categories.reduce((acc, c) => acc + c.n_series, 0);
  const totalWarnings =
    overview?.n_warnings ?? categories.reduce((acc, c) => acc + c.n_warnings, 0);

  const allWarnings = useMemo(() => overview?.warnings ?? [], [overview]);
  const filteredWarnings = useMemo(
    () => filterWarnings(allWarnings, catFilter, search),
    [allWarnings, catFilter, search],
  );

  const scaleMax = Math.max(meanSplit.cost, 1);
  const stockoutPct = Math.max(0, (displaySplit.stockout / scaleMax) * 100);
  const overstockPct = Math.max(0, (displaySplit.overstock / scaleMax) * 100);

  return (
    <div className="min-w-0 space-y-4">
      {/* Anuncio accesible solo del valor final tras conmutar */}
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>

      {/* Cabecera del Resumen */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-dc-ink">
            Resumen ejecutivo
          </h1>
          <p className="mt-1 text-[13px] text-dc-muted">
            {overview
              ? `Tienda CA_1 · Datos hasta el ${fullDate(overview.origin)} · Previsión a ${overview.horizon} días`
              : "Tienda CA_1 · Previsión diaria a 28 días"}
          </p>
        </div>

        <div className="flex flex-col items-start gap-1.5 lg:items-end">
          <div
            role="group"
            aria-label="Política de pedido"
            className="inline-flex max-w-full flex-wrap rounded-lg border border-dc-control bg-dc-bg p-0.5 sm:flex-nowrap"
          >
            <button
              type="button"
              aria-pressed={policy === "mean"}
              onClick={() => setPolicy("mean")}
              className={`min-h-8 rounded-md px-3 text-[13px] font-medium whitespace-nowrap transition ${
                policy === "mean"
                  ? "bg-dc-accent text-white"
                  : "text-dc-muted hover:text-dc-ink"
              }`}
            >
              Pedir la media
            </button>
            <button
              type="button"
              aria-pressed={policy === "optimal"}
              onClick={() => setPolicy("optimal")}
              className={`min-h-8 rounded-md px-3 text-[13px] font-medium whitespace-nowrap transition ${
                policy === "optimal"
                  ? "bg-dc-accent text-white"
                  : "text-dc-muted hover:text-dc-ink"
              }`}
            >
              Pedido τ*
            </button>
          </div>
          <p className="text-xs text-dc-muted">
            Costes supuestos y documentados, no de Walmart
          </p>
        </div>
      </div>

      {/* Tarjeta principal: ahorro + coste animado + franja de 4 KPI */}
      <section
        aria-label="Impacto económico y métricas clave"
        className="overflow-hidden rounded-xl border border-dc-line bg-dc-surface"
      >
        <div className="grid grid-cols-1 md:grid-cols-[1fr_1.22fr]">
          {/* Izquierda: ahorro fijo */}
          <div className="min-w-0 p-4 sm:px-5 sm:py-4.5">
            <p className="text-[13px] text-dc-muted">Ahorro por ventana de 28 días</p>
            <p className="mt-1.5 font-display text-[40px] leading-[1.08] font-semibold tracking-[-0.04em] text-dc-ink tabular-nums sm:text-[43px] lg:text-[48px]">
              {formatEuros(savingInfo.eur)}
            </p>
            <p className="mt-1.5 text-[13.5px] font-medium text-dc-ink">
              <span className="font-semibold text-dc-cyan-text tabular-nums">
                −{formatPct(savingInfo.pct, 1)}
              </span>{" "}
              frente a pedir la media
            </p>
            {savingInfo.ciLow !== null && savingInfo.ciHigh !== null && (
              <p className="mt-1 text-[13px] text-dc-muted tabular-nums">
                Intervalo de confianza del 95&nbsp;% (IC&nbsp;95&nbsp;%): de {formatEs(savingInfo.ciLow, 0)} a {formatEuros(savingInfo.ciHigh)}
              </p>
            )}
          </div>

          {/* Derecha: coste por ventana con barra proporcional */}
          <div className="min-w-0 border-t border-dc-line p-4 sm:px-5 sm:py-4.5 md:border-t-0 md:border-l">
            <p className="text-[13px] text-dc-muted">Coste por ventana</p>
            <p className="mt-1.5 font-display text-[25px] leading-tight font-semibold tracking-[-0.03em] text-dc-ink tabular-nums">
              {formatEuros(displaySplit.cost)}
            </p>

            {/* Barra a escala de «Pedir la media» con pista rayada y hueco de 2 px */}
            <div
              className="mt-3 flex h-4 w-full overflow-hidden rounded-[4px] border border-dc-line"
              style={HATCH_TRACK_STYLE}
              aria-hidden="true"
            >
              <div
                className="h-full shrink-0 bg-dc-indigo"
                style={{ width: `${stockoutPct}%` }}
              />
              <div
                className="ml-[2px] h-full shrink-0 bg-dc-cyan"
                style={{ width: `max(0px, calc(${overstockPct}% - 2px))` }}
              />
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 text-[12.5px] text-dc-muted">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-dc-indigo"
                  />
                  Rotura
                </span>
                <span className="mt-0.5 block text-[14px] font-semibold text-dc-ink tabular-nums">
                  {formatEuros(displaySplit.stockout)}
                </span>
              </div>
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-[2px] bg-dc-cyan"
                  />
                  Sobrestock
                </span>
                <span className="mt-0.5 block text-[14px] font-semibold text-dc-ink tabular-nums">
                  {formatEuros(displaySplit.overstock)}
                </span>
              </div>
              <div className="min-w-0 text-right">
                <span className="block truncate">Con la media</span>
                <span className="mt-0.5 block text-[14px] font-semibold text-dc-ink tabular-nums">
                  {formatEuros(meanSplit.cost)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Franja inferior de 4 KPI */}
        <div className="grid grid-cols-2 border-t border-dc-line lg:grid-cols-4">
          <div className="min-w-0 px-4 py-3">
            <span className="block font-display text-lg font-semibold tracking-[-0.02em] text-dc-ink tabular-nums">
              {formatEs(directModel?.wape.mean, 3)}
            </span>
            <span className="block text-[12.5px] leading-snug text-dc-muted">
              WAPE del modelo (error total entre ventas totales); media móvil:{" "}
              {formatEs(movingAverage?.wape.mean, 3)}
            </span>
          </div>

          <div className="min-w-0 border-l border-dc-line px-4 py-3">
            <span className="block font-display text-lg font-semibold tracking-[-0.02em] text-dc-ink tabular-nums">
              {wapeGainPct === null ? "n/d" : `−${formatPct(wapeGainPct, 1)}`}
            </span>
            <span className="block text-[12.5px] leading-snug text-dc-muted">
              de WAPE frente a la media móvil
            </span>
          </div>

          <div className="min-w-0 border-t border-dc-line px-4 py-3 lg:border-t-0 lg:border-l">
            <span className="block font-display text-lg font-semibold tracking-[-0.02em] text-dc-ink tabular-nums">
              {formatEs(totalProducts, 0)}
            </span>
            <span className="block text-[12.5px] leading-snug text-dc-muted">
              productos con previsión
            </span>
          </div>

          <div className="min-w-0 border-t border-l border-dc-line px-4 py-3 lg:border-t-0">
            <a
              href="#alertas"
              className="group inline-flex flex-col items-start rounded-sm focus-visible:outline-2"
            >
              <span className="font-display text-lg font-semibold tracking-[-0.02em] text-dc-amber tabular-nums">
                {formatEs(totalWarnings, 0)}
              </span>
              <span className="text-[12.5px] leading-snug text-dc-muted underline decoration-dc-control underline-offset-3 group-hover:text-dc-ink">
                productos sin ventas en 28 días o más
              </span>
            </a>
          </div>
        </div>
      </section>

      {/* Dos columnas inferiores: categorías + alertas */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
        {/* Tabla por categoría con barra de SKUs y Hallazgo clave */}
        <section
          aria-labelledby="titulo-categorias"
          className="min-w-0 rounded-xl border border-dc-line bg-dc-surface p-3.5 sm:p-4.5"
        >
          <h2
            id="titulo-categorias"
            className="font-display text-[15px] font-semibold tracking-[-0.005em] text-dc-ink"
          >
            Pedido τ* por categoría
          </h2>
          <p className="mt-0.5 text-[13px] text-dc-muted">
            Costes supuestos. El cuantil τ* es la parte de los días que el pedido busca cubrir:
            margen / (margen + sobrestock).
          </p>

          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-[12px] sm:text-[13px]">
              <thead>
                <tr className="border-b border-dc-line text-[11px] text-dc-muted sm:text-[12.5px]">
                  <th className="py-2 pr-1 text-left font-medium sm:pr-2">
                    <span className="sm:hidden" aria-hidden="true">
                      Cat.
                    </span>
                    <span className="sr-only sm:not-sr-only">Categoría</span>
                  </th>
                  <th className="px-1 py-2 text-right font-medium sm:px-2">Productos</th>
                  <th className="px-1 py-2 text-right font-medium whitespace-nowrap sm:px-2">
                    <span className="sm:hidden" aria-hidden="true">
                      Margen
                    </span>
                    <span className="sr-only sm:not-sr-only">Margen (sup.)</span>
                  </th>
                  <th className="px-1 py-2 text-right font-medium whitespace-nowrap sm:px-2">
                    <span className="sm:hidden" aria-hidden="true">
                      Sobr.
                    </span>
                    <span className="sr-only sm:not-sr-only">Sobrestock (sup.)</span>
                  </th>
                  <th className="px-1 py-2 text-right font-medium sm:px-2">τ*</th>
                  <th className="py-2 pl-1 text-right font-medium sm:pl-2">Alertas</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dc-line">
                {categories.map((cat) => {
                  const color = CATEGORY_COLORS[cat.cat_id] || THEME.indigo;
                  const widthPct = (cat.n_series / maxSkus) * 100;
                  return (
                    <tr key={cat.cat_id}>
                      <td className="py-2.5 pr-1 font-medium whitespace-nowrap text-dc-ink sm:pr-2">
                        <span className="inline-flex items-center gap-1.5 sm:gap-2">
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 shrink-0 rounded-[2px] sm:h-2.5 sm:w-2.5"
                            style={{ backgroundColor: color }}
                          />
                          {cat.cat_id}
                        </span>
                      </td>
                      <td className="px-1 py-2.5 text-right whitespace-nowrap text-dc-ink tabular-nums sm:px-2">
                        {formatEs(cat.n_series, 0)}
                        <span
                          aria-hidden="true"
                          className="mt-1 ml-auto block h-1.5 w-10 overflow-hidden rounded-full bg-dc-raised sm:w-20"
                        >
                          <span
                            className="block h-full rounded-full"
                            style={{ width: `${widthPct}%`, backgroundColor: color }}
                          />
                        </span>
                      </td>
                      <td className="px-1 py-2.5 text-right whitespace-nowrap text-dc-muted tabular-nums sm:px-2">
                        {formatPct(cat.stockout_margin * 100, 0)}
                      </td>
                      <td className="px-1 py-2.5 text-right whitespace-nowrap text-dc-muted tabular-nums sm:px-2">
                        {formatPct(cat.overstock_rate * 100, 0)}
                      </td>
                      <td className="px-1 py-2.5 text-right font-semibold whitespace-nowrap text-dc-ink tabular-nums sm:px-2">
                        {formatEs(cat.tau, 3)}
                      </td>
                      <td className="py-2.5 pl-1 text-right font-medium whitespace-nowrap text-dc-amber tabular-nums sm:pl-2">
                        {formatEs(cat.n_warnings, 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="mt-3.5 rounded-lg border border-dc-line bg-dc-raised px-3.5 py-2.5 text-[13px] leading-relaxed text-dc-muted">
            <strong className="font-semibold text-dc-ink">Hallazgo clave:</strong> la rotura
            cuesta entre{" "}
            <span className="text-dc-ink tabular-nums">
              {ratioRange ? formatEs(ratioRange.min, 1) : "n/d"}
            </span>{" "}
            y{" "}
            <span className="text-dc-ink tabular-nums">
              {ratioRange ? formatEs(ratioRange.max, 1) : "n/d"}
            </span>{" "}
            veces lo que el sobrestock, según la categoría. Por eso el Pedido τ* reduce el coste
            supuesto en{" "}
            <strong className="font-semibold text-dc-ink tabular-nums">
              {formatEuros(savingInfo.eur)}/ventana (−{formatPct(savingInfo.pct, 1)})
            </strong>
            .
          </p>
        </section>

        {/* Alertas sin ventas: las 62 en el DOM con desplazamiento propio igualado a la tarjeta de categorías en xl */}
        <div className="relative min-w-0">
          <section
            id="alertas"
            aria-labelledby="titulo-alertas"
            className="flex min-w-0 scroll-mt-4 flex-col rounded-xl border border-dc-line bg-dc-surface p-3.5 sm:p-4.5 xl:absolute xl:inset-0"
          >
            <div className="flex shrink-0 flex-wrap items-baseline justify-between gap-2">
              <h2
                id="titulo-alertas"
                className="font-display text-[15px] font-semibold tracking-[-0.005em] text-dc-ink"
              >
                Alertas sin ventas (≥ 28 días)
              </h2>
              {overview && (
                <span role="status" className="text-xs text-dc-muted tabular-nums">
                  {formatEs(filteredWarnings.length, 0)} de {formatEs(allWarnings.length, 0)}
                </span>
              )}
            </div>
            <p className="mt-0.5 shrink-0 text-[13px] text-dc-muted">
              El modelo recuerda lo que vendía cada producto y puede prever de más si lleva semanas
              sin ventas.
            </p>

            <div className="mt-3 flex shrink-0 flex-wrap items-center gap-2">
              <div className="relative min-w-[140px] flex-1">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-dc-muted"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar producto…"
                  aria-label="Buscar producto"
                  className="min-h-8 w-full rounded-lg border border-dc-control bg-dc-bg py-1 pr-2.5 pl-8 text-[13px] text-dc-ink placeholder:text-dc-muted"
                />
              </div>
              <select
                value={catFilter}
                aria-label="Filtrar por categoría"
                onChange={(e) => setCatFilter(e.target.value)}
                className="min-h-8 w-full max-w-full rounded-lg border border-dc-control bg-dc-bg py-1 pr-7 pl-2.5 text-[13px] text-dc-ink sm:w-auto"
              >
                <option value="ALL">Todas las categorías</option>
                <option value="FOODS">FOODS</option>
                <option value="HOUSEHOLD">HOUSEHOLD</option>
                <option value="HOBBIES">HOBBIES</option>
              </select>
            </div>

            {!overview ? (
              apiStatus === "waking" ? (
                <div className="mt-3 flex min-h-0 flex-1 items-center justify-center rounded-lg border border-dashed border-dc-line px-4 py-8 text-center text-[13px] text-dc-muted">
                  Esperando conexión con la API para cargar las alertas…
                </div>
              ) : (
                <div className="mt-3 flex min-h-0 flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-dc-control px-4 py-6 text-center text-[13px] text-dc-muted">
                  <p>No se pudieron cargar las alertas en vivo de la API.</p>
                  {onRetry && (
                    <button
                      type="button"
                      onClick={onRetry}
                      className="mt-3 inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-dc-accent px-3 py-1.5 text-xs font-medium text-white transition hover:brightness-110"
                    >
                      <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                      Reintentar
                    </button>
                  )}
                </div>
              )
            ) : (
              <div
                role="region"
                aria-label="Lista de alertas sin ventas"
                className="mt-3 max-h-[340px] min-h-0 flex-1 overflow-x-auto overflow-y-auto rounded-lg border border-dc-line xl:max-h-none"
              >
                <table className="w-full border-collapse text-[12px] sm:text-[13px]">
                  <thead className="sticky top-0 bg-dc-raised">
                    <tr className="border-b border-dc-line text-[12px] text-dc-muted">
                      <th className="py-2 pr-1 pl-2 text-left font-medium sm:pr-2 sm:pl-3">
                        Producto
                      </th>
                      <th className="hidden px-2 py-2 text-left font-medium sm:table-cell">
                        Categoría
                      </th>
                      <th className="px-1 py-2 text-right font-medium whitespace-nowrap sm:px-2">
                        Sin ventas
                      </th>
                      <th className="py-2 pr-2 pl-1 text-right font-medium sm:pr-3 sm:pl-2">
                        Acción
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-dc-line">
                    {filteredWarnings.map((item) => (
                      <tr key={item.id} className="hover:bg-dc-raised/60">
                        <td className="py-2 pr-1 pl-2 font-medium whitespace-nowrap text-dc-ink tabular-nums sm:py-1.5 sm:pr-2 sm:pl-3">
                          <span className="block">{item.item_id}</span>
                          <span className="mt-0.5 flex items-center gap-1 text-[11px] font-normal text-dc-muted sm:hidden">
                            <span
                              aria-hidden="true"
                              className="h-1.5 w-1.5 shrink-0 rounded-[2px]"
                              style={{
                                backgroundColor: CATEGORY_COLORS[item.cat_id] || THEME.indigo,
                              }}
                            />
                            {item.cat_id}
                          </span>
                        </td>
                        <td className="hidden px-2 py-1.5 whitespace-nowrap text-dc-muted sm:table-cell">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 shrink-0 rounded-[2px]"
                              style={{
                                backgroundColor: CATEGORY_COLORS[item.cat_id] || THEME.indigo,
                              }}
                            />
                            {item.cat_id}
                          </span>
                        </td>
                        <td className="px-1 py-2 text-right font-medium whitespace-nowrap text-dc-amber tabular-nums sm:px-2 sm:py-1.5">
                          {formatDaysSinceLastSale(item.days_since_last_sale)}
                        </td>
                        <td className="py-2 pr-2 pl-1 text-right whitespace-nowrap sm:py-1.5 sm:pr-3 sm:pl-2">
                          <button
                            type="button"
                            onClick={() => onSelectProduct(item.item_id)}
                            aria-label={`Inspeccionar ${item.item_id}`}
                            className="inline-flex min-h-7 min-w-7 items-center justify-center gap-1 rounded-md border border-dc-line bg-dc-raised px-1.5 py-0.5 text-xs font-medium text-dc-ink transition hover:border-dc-control sm:px-2"
                          >
                            <span className="hidden sm:inline">Inspeccionar</span>
                            <ArrowRight
                              aria-hidden="true"
                              className="h-3.5 w-3.5 shrink-0 sm:h-3 sm:w-3"
                            />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {filteredWarnings.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-3 py-6 text-center text-[13px] text-dc-muted">
                          No hay alertas que coincidan con el filtro.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
