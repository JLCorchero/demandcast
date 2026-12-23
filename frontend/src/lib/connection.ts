// Estado de conexión con la API y control de intentos concurrentes.

export type Endpoint = "overview" | "series" | "summary";
export type ApiStatus = "waking" | "ready" | "partial" | "error";
export type SummarySource = "api" | "respaldo";

const ENDPOINT_ORDER: readonly Endpoint[] = ["overview", "series", "summary"];

export function resolveConnection(
  settled: Record<Endpoint, PromiseSettledResult<unknown>>,
  previousSource: SummarySource,
): { status: "ready" | "partial"; missing: Endpoint[]; summarySource: SummarySource } {
  const missing: Endpoint[] = [];
  for (const endpoint of ENDPOINT_ORDER) {
    if (settled[endpoint].status === "rejected") {
      missing.push(endpoint);
    }
  }
  const summarySource: SummarySource =
    settled.summary.status === "fulfilled" ? "api" : previousSource;
  return {
    status: missing.length === 0 ? "ready" : "partial",
    missing,
    summarySource,
  };
}

export function statusLabel(status: ApiStatus, modelVersion?: string): string {
  if (status === "waking") return "Despertando…";
  if (status === "partial") return "API parcial";
  if (status === "error") return "Sin conexión";
  const shortVersion = modelVersion?.trim().slice(0, 7);
  return shortVersion ? `API v${shortVersion}` : "API ok";
}

export function createSequence(): { next(): number; isCurrent(token: number): boolean } {
  let current = 0;
  return {
    next: () => {
      current += 1;
      return current;
    },
    isCurrent: (token: number) => token === current,
  };
}
