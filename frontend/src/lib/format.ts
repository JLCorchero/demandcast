import { THEME } from "./theme.ts";

const esNumberCache = new Map<number, Intl.NumberFormat>();

function getFormatter(decimals: number): Intl.NumberFormat {
  let fmt = esNumberCache.get(decimals);
  if (!fmt) {
    // En ES2022 lib `useGrouping` solo declara boolean, pero es-ES requiere "always" para 4 cifras (p. ej. 3.049).
    const options = {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: "always",
    } as unknown as Intl.NumberFormatOptions;
    fmt = new Intl.NumberFormat("es-ES", options);
    esNumberCache.set(decimals, fmt);
  }
  return fmt;
}

export function formatEs(value: number | null | undefined, decimals = 2, suffix = ""): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "n/d";
  // Signo menos tipográfico, igual en toda la app.
  return getFormatter(decimals).format(value).replace("-", "−") + suffix;
}

export function formatEuros(value: number | null | undefined, decimals = 0): string {
  return formatEs(value, decimals, "\u00a0€");
}

export function formatPct(value: number | null | undefined, decimals = 1): string {
  return formatEs(value, decimals, "\u00a0%");
}

export function formatDaysSinceLastSale(days: number | null): string {
  return days === null ? "Nunca ha vendido" : `${days} días`;
}

/** Fecha ISO como DD/MM/AAAA. */
export function fullDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function shortDate(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

const MODEL_LABELS: Record<string, string> = {
  lightgbm_direct: "LightGBM directo",
  lightgbm_lag28: "LightGBM con ventas de hace 28 días o más",
  moving_average_28: "Media móvil (28 días)",
  seasonal_naive_7: "Repetir la semana anterior",
  naive: "Repetir el último día",
  "lightgbm_quantile pedido + CQR": "Pedido τ*",
};

export function modelLabel(key: string): string {
  return MODEL_LABELS[key] || key;
}

export const CATEGORY_COLORS: Record<string, string> = {
  FOODS: THEME.indigo,
  HOUSEHOLD: THEME.cyan,
  HOBBIES: THEME.neutral,
};

export const TOOLTIP_STYLE = {
  backgroundColor: THEME.raised,
  borderColor: THEME.line,
  borderRadius: "8px",
  color: THEME.ink,
  fontSize: "12px",
};

const FEATURE_LABELS: Record<string, string> = {
  mean_28: "Media de ventas, 28 días",
  mean_56: "Media de ventas, 56 días",
  mean_7: "Media de ventas, 7 días",
  last_sales: "Última venta registrada",
  std_28: "Variación de ventas, 28 días",
  zero_share_28: "Días sin ventas (%), 28 días",
  days_since_last_sale: "Días sin ventas",
  same_wday_last: "Mismo día de la semana anterior",
  same_wday_mean_4: "Media de los 4 últimos mismos días",
  history_days: "Antigüedad del histórico",
  item_id: "Identidad del producto",
  dept_id: "Departamento",
  cat_id: "Categoría",
  h: "Día de la previsión",
  sell_price: "Precio de venta",
  price_change_pct: "Cambio de precio (%)",
  price_rel_max: "Precio respecto al máximo",
  days_since_launch: "Días desde el lanzamiento",
  wday: "Día de la semana",
  month: "Mes",
  week_of_year: "Semana del año",
  day_of_month: "Día del mes",
  snap_CA: "Ayuda SNAP en California",
  snap_ca: "Ayuda SNAP en California",
  event_name_1: "Evento",
  event_type_1: "Tipo de evento",
  is_event: "Día con evento",
};

export function featureLabel(name: string): string {
  return FEATURE_LABELS[name] || name;
}
