/**
 * Where does BMSSP ÷ Dijkstra fall below 1?
 *
 * - `measured` — the data itself crosses 1 between two sizes; the crossover is
 *   interpolated on log-log axes between them. No extrapolation involved.
 * - `projected` — no crossing in range, but the fitted trend is falling; the
 *   crossover is where the fitted line reaches 1. An extrapolation, and
 *   labelled as one everywhere it is shown.
 * - `diverging` — the fitted trend is flat or rising; no crossover predicted.
 * - `always-below` — BMSSP is already ahead at the smallest size measured.
 * - `insufficient` — fewer than two usable points.
 */
export type CrossoverStatus = "measured" | "projected" | "diverging" | "always-below" | "insufficient";

export interface TrendPoint {
  readonly n: number;
  readonly ratio: number;
}

export interface Trend {
  readonly status: CrossoverStatus;
  /** Least-squares fit of ln(ratio) = intercept + slope · ln(n). */
  readonly slope: number;
  readonly intercept: number;
  /** Coefficient of determination of the fit, in [0, 1]. */
  readonly r2: number;
  /** Vertex count where the ratio reaches 1, for `measured` and `projected`. */
  readonly crossoverN: number | null;
}

export function fitTrend(points: readonly TrendPoint[]): Trend {
  const usable = points
    .filter((p) => p.n > 0 && p.ratio > 0 && Number.isFinite(p.ratio))
    .slice()
    .sort((a, b) => a.n - b.n);
  if (usable.length < 2) {
    return { status: "insufficient", slope: NaN, intercept: NaN, r2: NaN, crossoverN: null };
  }

  const xs = usable.map((p) => Math.log(p.n));
  const ys = usable.map((p) => Math.log(p.ratio));
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length;
  const meanY = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < xs.length; i++) {
    sxx += (xs[i] - meanX) ** 2;
    sxy += (xs[i] - meanX) * (ys[i] - meanY);
    syy += (ys[i] - meanY) ** 2;
  }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = meanY - slope * meanX;
  const r2 = syy === 0 ? 1 : (sxy * sxy) / (sxx * syy);
  const fit = { slope, intercept, r2 };

  if (usable[0].ratio < 1) return { ...fit, status: "always-below", crossoverN: null };

  for (let i = 1; i < usable.length; i++) {
    if (ys[i - 1] >= 0 && ys[i] < 0) {
      // ln(ratio) is linear in ln(n) between the two sizes; solve for 0.
      const x = xs[i - 1] + ((0 - ys[i - 1]) * (xs[i] - xs[i - 1])) / (ys[i] - ys[i - 1]);
      return { ...fit, status: "measured", crossoverN: Math.exp(x) };
    }
  }

  if (slope < 0) return { ...fit, status: "projected", crossoverN: Math.exp(-intercept / slope) };
  return { ...fit, status: "diverging", crossoverN: null };
}

/** The fitted ratio at `n`, for drawing the trend line. */
export function trendAt(trend: Trend, n: number): number {
  return Math.exp(trend.intercept + trend.slope * Math.log(n));
}
