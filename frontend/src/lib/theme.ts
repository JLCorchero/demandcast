// Tokens de color de la Consola B2B (sin imports).
// Stub mínimo de la Entrega 1 (rojo); los valores definitivos de `control`, `danger` y `accent`
// y la fórmula WCAG de `contrastRatio` se implementan en la Entrega 2.

export const THEME = {
  bg: "#0a0e14",
  main: "#0d121a",
  surface: "#111722",
  raised: "#161e2b",
  line: "#212b3b",
  control: "#000000",
  ink: "#e9eef6",
  muted: "#9ba8ba",
  indigo: "#7c8cff",
  cyan: "#1fa9bd",
  cyanText: "#58c9d9",
  amber: "#e3ad55",
  neutral: "#8e9db3",
  danger: "#000000",
  accent: "#000000",
} as const;

export function contrastRatio(_a: string, _b: string): number {
  return 0;
}
