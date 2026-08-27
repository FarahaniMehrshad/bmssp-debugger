/** Renders a distance label for display, including the infinities. */
export function formatNumber(x: number | null | undefined): string {
  if (x === Infinity) return "∞";
  if (x === -Infinity) return "−∞";
  if (x === null || x === undefined) return "—";
  if (typeof x !== "number" || Number.isNaN(x)) return String(x);
  return Number.isInteger(x) ? String(x) : x.toFixed(2);
}

export function clamp(value: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, value));
}
