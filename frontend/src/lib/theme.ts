// Tokens de color de la Consola B2B (sin imports).
// Deben coincidir con `@theme` en `frontend/src/index.css` (verificado por `theme.test.ts`).

export const THEME = {
  bg: "#0a0e14",
  main: "#0d121a",
  surface: "#111722",
  raised: "#161e2b",
  line: "#212b3b",
  control: "#5f7087",
  ink: "#e9eef6",
  muted: "#9ba8ba",
  indigo: "#7c8cff",
  cyan: "#1fa9bd",
  cyanText: "#58c9d9",
  amber: "#e3ad55",
  neutral: "#8e9db3",
  danger: "#f87171",
  accent: "#4f5bd5",
} as const;

function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  const normalized =
    clean.length === 3
      ? clean
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : clean;
  const value = Number.parseInt(normalized, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexColor(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Ratio de contraste WCAG 2.x entre dos colores hexadecimales (rango 1..21). */
export function contrastRatio(a: string, b: string): number {
  const lumA = relativeLuminance(a);
  const lumB = relativeLuminance(b);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}
