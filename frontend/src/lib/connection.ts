// Estado de conexión con la API y control de intentos concurrentes.
// Stub mínimo de la Entrega 1 (rojo); la lógica real se implementa en la Entrega 2.

export type Endpoint = "overview" | "series" | "summary";
export type ApiStatus = "waking" | "ready" | "partial" | "error";
export type SummarySource = "api" | "respaldo";

export function resolveConnection(
  _settled: Record<Endpoint, PromiseSettledResult<unknown>>,
  previousSource: SummarySource,
): { status: "ready" | "partial"; missing: Endpoint[]; summarySource: SummarySource } {
  return { status: "partial", missing: [], summarySource: previousSource };
}

export function statusLabel(_status: ApiStatus, _modelVersion?: string): string {
  return "";
}

export function createSequence(): { next(): number; isCurrent(token: number): boolean } {
  return {
    next: () => 0,
    isCurrent: () => false,
  };
}
