import { AlertCircle, Loader2, RefreshCw } from "lucide-react";

interface ApiStatusBannerProps {
  status: "waking" | "ready" | "partial" | "error";
  elapsedSeconds: number;
  errorMessage: string | null;
  onRetry: () => void;
  missingEndpoints?: string[];
}

const ENDPOINT_LABELS: Record<string, string> = {
  summary: "resumen del backtesting",
  overview: "alertas y categorías",
  series: "catálogo de productos",
};

export function ApiStatusBanner({
  status,
  elapsedSeconds,
  errorMessage,
  onRetry,
  missingEndpoints = [],
}: ApiStatusBannerProps) {
  if (status === "ready") return null;

  if (status === "waking") {
    return (
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dc-line bg-dc-surface px-4 py-3 text-sm text-dc-ink">
        <div className="flex items-center gap-3">
          <Loader2 aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin text-dc-indigo" />
          <div>
            <span role="status" aria-live="polite">
              <span className="font-semibold">Despertando la API…</span>{" "}
              <span className="text-dc-muted">
                El Space de Hugging Face duerme tras 48 h sin visitas y tarda un poco en arrancar
              </span>
            </span>{" "}
            <span className="text-dc-muted tabular-nums">({elapsedSeconds} s).</span>{" "}
            <span className="text-dc-muted">
              Mientras tanto puedes explorar <strong>Backtesting</strong> y el{" "}
              <strong>Simulador What-If</strong>.
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (status === "partial") {
    const missingText =
      missingEndpoints.length > 0
        ? missingEndpoints.map((ep) => ENDPOINT_LABELS[ep] ?? ep).join(", ")
        : "algunos datos en vivo";
    return (
      <div
        role="alert"
        className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dc-control bg-dc-surface px-4 py-3 text-sm text-dc-ink"
      >
        <div className="flex items-center gap-3">
          <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-dc-danger" />
          <div>
            <span className="font-semibold text-dc-danger">API parcial:</span>{" "}
            <span className="text-dc-muted">no se pudo cargar {missingText}.</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-dc-accent px-3 py-1.5 text-xs font-medium text-white transition hover:brightness-110"
        >
          <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dc-control bg-dc-surface px-4 py-3 text-sm text-dc-ink"
    >
      <div className="flex items-center gap-3">
        <AlertCircle aria-hidden="true" className="h-4 w-4 shrink-0 text-dc-danger" />
        <div>
          <span className="font-semibold text-dc-danger">API no disponible:</span>{" "}
          <span className="text-dc-muted">
            {errorMessage || "No se pudo conectar con el servidor."}
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-dc-accent px-3 py-1.5 text-xs font-medium text-white transition hover:brightness-110"
      >
        <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
        Reintentar
      </button>
    </div>
  );
}
