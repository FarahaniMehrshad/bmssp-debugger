import type { RatioPoint, SeriesSummary } from "../core/bench/aggregate";
import { SERIES_LABELS, type SeriesId } from "../core/bench/sweep";
import { fitTrend, trendAt, type Trend } from "../core/bench/trend";
import { OP_KINDS, type OpKind } from "../core/metrics/OpCounts";
import { palette } from "../styles/palette";

/** Fixed colour per series — color follows the entity, never its position. */
export const SERIES_COLORS: Readonly<Record<SeriesId, string>> = {
  dijkstra: palette.chartDijkstra,
  bmssp: palette.chartBmssp,
  "bmssp-fixed": palette.chartBmsspFixed,
};

const SERIES_ORDER: readonly SeriesId[] = ["dijkstra", "bmssp", "bmssp-fixed"];

/** Direct end-of-line labels; the legend carries the full names. */
export const SERIES_SHORT_LABELS: Readonly<Record<SeriesId, string>> = {
  dijkstra: "Dijkstra",
  bmssp: "BMSSP",
  "bmssp-fixed": "BMSSP studio k,t",
};

export interface ChartSeries {
  readonly id: string;
  readonly label: string;
  /** Direct label drawn at the line's end; omitted for fitted lines. */
  readonly short?: string;
  readonly color: string;
  readonly values: readonly (number | null)[];
  /** Fitted lines are dashed: they are a model, not measurements. */
  readonly fitted?: boolean;
}

export interface ChartData {
  readonly xs: readonly number[];
  readonly series: readonly ChartSeries[];
}

/** Compact counts and sizes: 1,024 → 1.0k, 1,048,576 → 1.05M. */
export function compact(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(abs >= 1e10 ? 1 : 2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(abs >= 1e7 ? 1 : 2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(abs >= 1e4 ? 0 : 1)}k`;
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export function formatMs(ms: number): string {
  if (!Number.isFinite(ms)) return "—";
  if (ms >= 1000) return `${(ms / 1000).toFixed(ms >= 10_000 ? 1 : 2)} s`;
  if (ms >= 10) return `${ms.toFixed(0)} ms`;
  return `${ms.toFixed(2)} ms`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return "—";
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${(minutes / 60).toFixed(1)} h`;
}

const sizesOf = (summaries: readonly SeriesSummary[]) => [...new Set(summaries.map((s) => s.n))].sort((a, b) => a - b);

/** One line per series of a per-size metric (median ops or median time). */
export function buildMetricChart(
  summaries: readonly SeriesSummary[],
  metric: "totalOps" | "timeMs",
): ChartData {
  const xs = sizesOf(summaries);
  const present = SERIES_ORDER.filter((id) => summaries.some((s) => s.series === id));
  return {
    xs,
    series: present.map((id) => ({
      id,
      label: SERIES_LABELS[id],
      short: SERIES_SHORT_LABELS[id],
      color: SERIES_COLORS[id],
      values: xs.map((n) => summaries.find((s) => s.series === id && s.n === n)?.[metric] ?? null),
    })),
  };
}

export interface RatioChart extends ChartData {
  readonly trend: Trend;
}

/**
 * BMSSP ÷ Dijkstra per size, with the paper-parameter trend fitted through
 * it. When the crossover is only projected, the x range is extended to reach
 * it (up to 16× the largest size) so the dashed fit visibly meets 1.
 */
export function buildRatioChart(ratios: readonly RatioPoint[], metric: "opsRatio" | "timeRatio"): RatioChart {
  const paper = ratios.filter((r) => r.series === "bmssp");
  const trend = fitTrend(paper.map((r) => ({ n: r.n, ratio: r[metric] })));
  const measured = [...new Set(ratios.map((r) => r.n))].sort((a, b) => a - b);
  const xs = [...measured];
  const last = measured[measured.length - 1];
  if (trend.status === "projected" && trend.crossoverN !== null && last !== undefined) {
    if (trend.crossoverN > last && trend.crossoverN <= last * 16) xs.push(Math.ceil(trend.crossoverN * 1.15));
  }

  const series: ChartSeries[] = (["bmssp", "bmssp-fixed"] as const)
    .filter((id) => ratios.some((r) => r.series === id))
    .map((id) => ({
      id,
      label: SERIES_LABELS[id],
      short: SERIES_SHORT_LABELS[id],
      color: SERIES_COLORS[id],
      values: xs.map((n) => ratios.find((r) => r.series === id && r.n === n)?.[metric] ?? null),
    }));
  if (trend.status !== "insufficient") {
    series.push({
      id: "trend",
      label: "Fitted trend (paper k, t)",
      color: SERIES_COLORS.bmssp,
      values: xs.map((n) => trendAt(trend, n)),
      fitted: true,
    });
  }
  return { xs, series, trend };
}

export interface CrossoverCallout {
  readonly headline: string;
  readonly detail: string;
  readonly tone: "measured" | "projected" | "none";
}

/** Plain-language reading of a trend; projections always say so. */
export function describeCrossover(trend: Trend, measuredMax: number | null, what: string): CrossoverCallout {
  const fit = Number.isFinite(trend.r2) ? ` Fit r² = ${trend.r2.toFixed(2)}.` : "";
  switch (trend.status) {
    case "measured":
      return {
        headline: `BMSSP ahead on ${what} from ≈ ${compact(trend.crossoverN ?? NaN)} vertices`,
        detail: `Measured: the ratio crosses 1 between two sizes in this run (interpolated on log axes).${fit}`,
        tone: "measured",
      };
    case "projected":
      return {
        headline: `Projected crossover on ${what} at ≈ ${compact(trend.crossoverN ?? NaN)} vertices`,
        detail: `Extrapolated from the fitted trend beyond the largest size measured${
          measuredMax ? ` (${compact(measuredMax)})` : ""
        } — not observed.${fit}`,
        tone: "projected",
      };
    case "always-below":
      return { headline: `BMSSP ahead on ${what} at every size measured`, detail: `No crossover inside this range.${fit}`, tone: "measured" };
    case "diverging":
      return { headline: `No crossover on ${what} in sight`, detail: `The ratio is not falling with n in this range.${fit}`, tone: "none" };
    default:
      return { headline: `Not enough sizes yet for ${what}`, detail: "At least two sizes are needed to fit a trend.", tone: "none" };
  }
}

export interface BreakdownRow {
  readonly kind: OpKind;
  readonly values: readonly { readonly series: SeriesId; readonly value: number; readonly share: number }[];
}

/** Per-category medians at one size, each scaled against the largest cell so bars compare across rows. */
export function buildBreakdown(summaries: readonly SeriesSummary[], n: number): BreakdownRow[] {
  const atN = SERIES_ORDER.map((id) => summaries.find((s) => s.series === id && s.n === n)).filter(
    (s): s is SeriesSummary => s !== undefined,
  );
  const max = Math.max(1, ...atN.flatMap((s) => OP_KINDS.map((kind) => s.ops[kind])));
  return OP_KINDS.map((kind) => ({
    kind,
    values: atN.map((s) => ({ series: s.series, value: s.ops[kind], share: s.ops[kind] / max })),
  }));
}

export interface ResultRow {
  readonly n: number;
  readonly m: number;
  readonly cells: readonly { readonly series: SeriesId; readonly ops: number; readonly timeMs: number; readonly params: string }[];
  readonly opsRatio: number | null;
  readonly timeRatio: number | null;
  readonly allCorrect: boolean;
}

/** The table view: every value the charts show, readable without hovering. */
export function buildResultRows(summaries: readonly SeriesSummary[], ratios: readonly RatioPoint[]): ResultRow[] {
  return sizesOf(summaries).map((n) => {
    const atN = SERIES_ORDER.map((id) => summaries.find((s) => s.series === id && s.n === n)).filter(
      (s): s is SeriesSummary => s !== undefined,
    );
    const ratio = ratios.find((r) => r.series === "bmssp" && r.n === n);
    return {
      n,
      m: atN[0]?.m ?? 0,
      cells: atN.map((s) => ({
        series: s.series,
        ops: s.totalOps,
        timeMs: s.timeMs,
        params: s.params ? `k=${s.params.k}, t=${s.params.t}` : "",
      })),
      opsRatio: ratio?.opsRatio ?? null,
      timeRatio: ratio?.timeRatio ?? null,
      allCorrect: atN.every((s) => s.allCorrect),
    };
  });
}
