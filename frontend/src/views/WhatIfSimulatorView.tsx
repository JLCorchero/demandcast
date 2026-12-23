import { useMemo, useState } from "react";
import { Calculator, Info, RotateCcw, Sliders } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { KpiCard } from "../components/KpiCard";
import { formatEs, formatEuros, formatPct, TOOLTIP_STYLE } from "../lib/format";
import { THEME } from "../lib/theme";
import {
  curvePoint,
  defaultAssumptions,
  MARGIN_LIMITS,
  OVERSTOCK_LIMITS,
  whatIf,
} from "../lib/whatIf";
import type { BacktestSummary } from "../types/api";

interface WhatIfSimulatorViewProps {
  summary: BacktestSummary;
}

const CURVE_RATIOS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20];
const CURVE_TICKS = [1, 5, 10, 15, 20];
const Y_TICKS = [50, 60, 70, 80, 90, 100];

// Curva τ* = r / (r + 1): no depende de los datos.
const SENSITIVITY_DATA = CURVE_RATIOS.map((r) => ({
  ratio: r,
  tauPct: curvePoint(r).tauPct,
}));

function policyLabel(level: number | null): string {
  return level === null ? "Pedir la media" : `Cuantil ${formatEs(level, 3)}`;
}

export function WhatIfSimulatorView({ summary }: WhatIfSimulatorViewProps) {
  const sweep = summary.order_policy_sweep;
  const defaults = useMemo(() => defaultAssumptions(sweep), [sweep]);
  const categories = useMemo(() => Object.keys(defaults), [defaults]);

  const initialCategory = categories[0] ?? "FOODS";
  const [category, setCategory] = useState<string>(initialCategory);
  const [marginPct, setMarginPct] = useState<number>(
    defaults[initialCategory]?.marginPct ?? MARGIN_LIMITS.min
  );
  const [overstockPct, setOverstockPct] = useState<number>(
    defaults[initialCategory]?.overstockPct ?? OVERSTOCK_LIMITS.min
  );

  const handleCategoryChange = (cat: string) => {
    setCategory(cat);
    const base = defaults[cat];
    if (base) {
      setMarginPct(base.marginPct);
      setOverstockPct(base.overstockPct);
    }
  };

  const resetDefaults = () => handleCategoryChange(category);

  const baseDef = defaults[category] ?? {
    marginPct: MARGIN_LIMITS.min,
    overstockPct: OVERSTOCK_LIMITS.min,
  };
  const baseTau = baseDef.marginPct / (baseDef.marginPct + baseDef.overstockPct);
  const baseRatio = baseDef.marginPct / baseDef.overstockPct;

  const result = useMemo(
    () => whatIf(sweep, category, { marginPct, overstockPct }),
    [sweep, category, marginPct, overstockPct]
  );

  const point = useMemo(() => curvePoint(result.ratio), [result.ratio]);
  const basePoint = useMemo(() => curvePoint(baseRatio), [baseRatio]);
  const trackMax = result.maxCost > 0 ? result.maxCost : 1;

  return (
    <div className="space-y-4">
      {/* Encabezado compacto */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold tracking-tight text-dc-ink sm:text-2xl">
            Simulador What-If
          </h1>
          <p className="mt-0.5 text-sm text-dc-muted">
            Ajusta cuánto cuesta una rotura y cuánto lo que sobra para ver qué política de pedido
            sale más barata.
          </p>
        </div>

        <button
          type="button"
          onClick={resetDefaults}
          className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-dc-control bg-dc-surface px-3 py-1.5 text-xs font-medium text-dc-ink transition hover:bg-dc-raised"
        >
          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
          Restaurar supuestos ({category})
        </button>
      </div>

      {/* Aviso de supuestos en tono azul/gris, nunca ámbar */}
      <p className="flex items-start gap-2 rounded-xl border border-dc-indigo/30 bg-dc-indigo/10 px-3.5 py-2.5 text-xs leading-relaxed text-dc-ink">
        <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dc-indigo" />
        <span>
          <strong>Coste estimado con supuestos:</strong> las previsiones y los pedidos no cambian,
          solo se recalcula el coste de las políticas ya entrenadas en las ventanas W1–W4 (valores
          base:{" "}
          {Object.entries(sweep.assumptions)
            .map(([cat, a]) => `${cat} ${formatEs(a.tau, 3)}`)
            .join(", ")}
          ).
        </span>
      </p>

      {/* Bloque principal: parámetros y costes por política visibles en 1440×1000 sin desplazar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Columna izquierda: parámetros + 2 KPI */}
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-5">
        <section
          aria-label="Parámetros de negocio"
          className="flex min-w-0 grow flex-col gap-4 rounded-xl border border-dc-line bg-dc-surface p-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-dc-ink">
            <Sliders aria-hidden="true" className="h-4 w-4 text-dc-indigo" />
            <h2 className="font-display text-sm font-semibold">Parámetros de negocio</h2>
          </div>

          <div
            role="group"
            aria-label="Categoría"
            className="grid grid-cols-3 gap-2"
          >
            {categories.map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleCategoryChange(cat)}
                  aria-pressed={active}
                  className={`min-h-9 rounded-lg border px-2 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-dc-accent bg-dc-accent text-white"
                      : "border-dc-control bg-dc-raised text-dc-ink hover:border-dc-indigo"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
              <label htmlFor="whatif-margin" className="font-medium text-dc-ink">
                Margen perdido por rotura
              </label>
              <span className="font-semibold text-dc-indigo tabular-nums">
                {marginPct} % del precio
              </span>
            </div>
            <input
              id="whatif-margin"
              type="range"
              min={MARGIN_LIMITS.min}
              max={MARGIN_LIMITS.max}
              step={MARGIN_LIMITS.step}
              value={marginPct}
              aria-valuetext={`${marginPct} % del precio`}
              onChange={(e) => setMarginPct(Number(e.target.value))}
              className="h-7 w-full cursor-pointer accent-dc-indigo"
            />
            <div className="flex justify-between text-[11px] text-dc-muted tabular-nums">
              <span>{MARGIN_LIMITS.min} %</span>
              <span>
                Base {category}: {baseDef.marginPct} %
              </span>
              <span>{MARGIN_LIMITS.max} %</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
              <label htmlFor="whatif-overstock" className="font-medium text-dc-ink">
                Coste de lo que sobra
              </label>
              <span className="font-semibold text-dc-cyan-text tabular-nums">
                {overstockPct} % del precio
              </span>
            </div>
            <input
              id="whatif-overstock"
              type="range"
              min={OVERSTOCK_LIMITS.min}
              max={OVERSTOCK_LIMITS.max}
              step={OVERSTOCK_LIMITS.step}
              value={overstockPct}
              aria-valuetext={`${overstockPct} % del precio`}
              onChange={(e) => setOverstockPct(Number(e.target.value))}
              className="h-7 w-full cursor-pointer accent-dc-cyan"
            />
            <div className="flex justify-between text-[11px] text-dc-muted tabular-nums">
              <span>{OVERSTOCK_LIMITS.min} %</span>
              <span>
                Base {category}: {baseDef.overstockPct} %
              </span>
              <span>{OVERSTOCK_LIMITS.max} %</span>
            </div>
          </div>

          <div className="rounded-lg border border-dc-line bg-dc-raised p-3 text-xs leading-relaxed text-dc-muted">
            <p className="font-semibold text-dc-ink tabular-nums">
              τ* = margen / (margen + sobrestock) = {marginPct} / ({marginPct} + {overstockPct}) ={" "}
              {formatEs(result.tau, 3)}
            </p>
            <p className="mt-1.5">
              Un cuantil marca qué parte de los días queda cubierta: pedir el cuantil 0,75 cubre la
              demanda unos 3 de cada 4 días. Cuando una rotura cuesta{" "}
              <strong className="text-dc-ink tabular-nums">{formatEs(result.ratio, 1)}×</strong> más
              que lo que sobra, conviene apuntar al{" "}
              <strong className="text-dc-ink tabular-nums">{formatPct(result.tau * 100, 1)}</strong>.
            </p>
          </div>
        </section>

          <div className="grid grid-cols-2 gap-3">
            <KpiCard
              compact
              title="Cuantil óptimo τ*"
              value={formatEs(result.tau, 3)}
              badge={`Base: ${formatEs(baseTau, 3)}`}
              badgeTone="indigo"
              icon={<Calculator aria-hidden="true" className="h-4 w-4" />}
            />
            <KpiCard
              compact
              title="Ratio rotura / sobrestock"
              value={`${formatEs(result.ratio, 1)}×`}
              badge={result.ratio >= 3 ? "Asimetría alta" : "Equilibrado"}
              badgeTone="slate"
            />
          </div>
        </div>

        {/* Columna derecha: costes estimados por política */}
        <div className="flex min-w-0 flex-col gap-4 lg:col-span-7">
          <section
            aria-label={`Coste estimado con supuestos por política en ${category}`}
            className="min-w-0 grow rounded-xl border border-dc-line bg-dc-surface p-4"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-dc-ink">
                Coste estimado con supuestos · {category}
              </h2>
              <span className="inline-flex flex-wrap items-center gap-3 text-[11px] text-dc-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-[2px] bg-dc-indigo"
                  />
                  Rotura
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-[2px] bg-dc-cyan"
                  />
                  Sobrestock
                </span>
              </span>
            </div>
            <p className="mt-0.5 text-xs text-dc-muted">
              Media por ventana de 28 días (W1–W4) con margen {marginPct} % y sobrestock{" "}
              {overstockPct} %.
            </p>

            <div className="mt-3 space-y-2.5">
              {result.costs.map((c) => {
                const isBest = result.best?.policy === c.policy;
                const stockoutWidth = (c.stockout / trackMax) * 100;
                const overstockWidth = (c.overstock / trackMax) * 100;
                return (
                  <div key={c.policy} className="min-w-0 text-xs">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <span
                        className={`font-medium ${
                          isBest ? "text-dc-cyan-text" : "text-dc-ink"
                        }`}
                      >
                        {policyLabel(c.level)}
                        {isBest && (
                          <span className="ml-2 inline-flex rounded-full border border-dc-cyan/30 bg-dc-cyan/15 px-2 py-0.5 text-[11px] font-medium text-dc-cyan-text">
                            Más barata
                          </span>
                        )}
                      </span>
                      <span className="font-semibold text-dc-ink tabular-nums">
                        {formatEuros(c.cost)}
                      </span>
                    </div>

                    <div
                      className="mt-1 flex h-2.5 w-full overflow-hidden rounded-[3px] bg-dc-raised"
                      aria-hidden="true"
                    >
                      <div
                        className="h-full shrink-0 bg-dc-indigo"
                        style={{ width: `${stockoutWidth}%` }}
                      />
                      <div
                        className="ml-[2px] h-full shrink-0 bg-dc-cyan"
                        style={{ width: `max(0px, calc(${overstockWidth}% - 2px))` }}
                      />
                    </div>

                    <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-dc-muted tabular-nums">
                      <span>Rotura: {formatEuros(c.stockout)}</span>
                      <span>Sobrestock: {formatEuros(c.overstock)}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {result.best && result.mean && (
              <p className="mt-3 rounded-lg border border-dc-line bg-dc-raised px-3 py-2 text-xs leading-relaxed text-dc-muted">
                Mejor política:{" "}
                <strong className="text-dc-ink">{policyLabel(result.best.level)}</strong>
                {result.best.level === null
                  ? ": con estos supuestos ningún cuantil mejora a pedir la media."
                  : `, ahorra ${formatEuros(result.saving)} por ventana (${formatPct(result.savingPct, 1)}) frente a pedir la media.`}{" "}
                τ* teórico = <span className="tabular-nums">{formatEs(result.tau, 3)}</span>
                {result.nearest !== null && (
                  <>
                    ; nivel entrenado más cercano:{" "}
                    <span className="tabular-nums">{formatEs(result.nearest, 3)}</span>
                  </>
                )}
                .
              </p>
            )}

            {result.belowTrained && (
              <p className="mt-2.5 flex items-start gap-2 rounded-lg border border-dc-indigo/30 bg-dc-indigo/10 px-3 py-2 text-xs text-dc-ink">
                <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dc-indigo" />
                <span>No hay cuantil entrenado cerca de τ*; la comparación es aproximada.</span>
              </p>
            )}
          </section>
        </div>
      </div>

      {/* Curva de sensibilidad */}
      <section
        aria-label="Curva de sensibilidad del cuantil óptimo"
        className="min-w-0 rounded-xl border border-dc-line bg-dc-surface p-4"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-dc-ink">
            Curva de sensibilidad · Ratio de coste frente a cuantil τ*
          </h2>
          <p className="text-xs text-dc-muted tabular-nums">
            Punto índigo: configuración actual ({formatEs(result.ratio, 1)}×). Línea discontinua:
            base de {category} ({formatEs(baseRatio, 1)}×).
          </p>
        </div>

        {point.outside && (
          <p className="mt-2 flex items-start gap-2 rounded-lg border border-dc-indigo/30 bg-dc-indigo/10 px-3 py-2 text-xs text-dc-ink">
            <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-dc-indigo" />
            <span>
              El ratio actual (<span className="tabular-nums">{formatEs(result.ratio, 1)}×</span>)
              queda fuera del tramo dibujado (1×–20×): el punto se muestra sobre la curva en{" "}
              <span className="tabular-nums">{formatEs(point.ratio, 0)}×</span> (
              <span className="tabular-nums">{formatPct(point.tauPct, 1)}</span>).
            </span>
          </p>
        )}

        <figure
          className="mt-3 h-60 w-full min-w-0"
          aria-label="Gráfica de líneas: cuantil óptimo τ* frente al ratio entre rotura y sobrestock, con el punto de la configuración actual y la línea del supuesto base."
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              accessibilityLayer
              data={SENSITIVITY_DATA}
              margin={{ top: 10, right: 20, left: 0, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke={THEME.line} />
              <XAxis
                dataKey="ratio"
                type="number"
                domain={[1, 20]}
                ticks={CURVE_TICKS}
                interval={0}
                tick={{ fontSize: 11, fill: THEME.muted }}
                stroke={THEME.control}
                tickFormatter={(v) => `${formatEs(Number(v), 0)}×`}
              />
              <YAxis
                domain={[45, 100]}
                ticks={Y_TICKS}
                interval={0}
                width={48}
                tick={{ fontSize: 11, fill: THEME.muted }}
                stroke={THEME.control}
                tickFormatter={(v) => `${formatEs(Number(v), 0)}\u00a0%`}
              />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                labelFormatter={(v) => `Ratio rotura / sobrestock: ${formatEs(Number(v), 1)}×`}
                formatter={(v) => [`${formatEs(Number(v), 1)} %`, "Cuantil óptimo τ*"]}
              />
              <ReferenceLine
                x={basePoint.ratio}
                stroke={THEME.neutral}
                strokeDasharray="4 4"
              />
              <Line
                type="monotone"
                dataKey="tauPct"
                name="Cuantil óptimo τ*"
                stroke={THEME.indigo}
                strokeWidth={2.5}
                dot={false}
                isAnimationActive={false}
              />
              <ReferenceDot
                x={point.ratio}
                y={point.tauPct}
                r={6}
                fill={THEME.indigo}
                stroke={THEME.surface}
                strokeWidth={2}
              />
            </LineChart>
          </ResponsiveContainer>
        </figure>
      </section>
    </div>
  );
}
