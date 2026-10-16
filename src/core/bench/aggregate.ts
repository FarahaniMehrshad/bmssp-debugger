import type { BmsspParameters } from "../algorithm/ExecutionContext";
import { createOpCounts, OP_KINDS, type OpCounts } from "../metrics/OpCounts";
import { median, type SeriesId, type SweepPoint } from "./sweep";

export interface SeriesSummary {
  readonly series: SeriesId;
  readonly n: number;
  readonly m: number;
  readonly instances: number;
  readonly params: BmsspParameters | null;
  /** Medians across instances. */
  readonly totalOps: number;
  readonly timeMs: number;
  readonly ops: Readonly<OpCounts>;
  readonly allCorrect: boolean;
}

export interface RatioPoint {
  readonly series: Exclude<SeriesId, "dijkstra">;
  readonly n: number;
  /** Median over instances of BMSSP ÷ Dijkstra on the *same* instance. */
  readonly opsRatio: number;
  readonly timeRatio: number;
}

export interface SweepSummary {
  readonly summaries: readonly SeriesSummary[];
  readonly ratios: readonly RatioPoint[];
}

/**
 * Collapses raw points into one row per (series, n). Ratios are paired: each
 * BMSSP run is divided by Dijkstra on the same graph before taking the median,
 * which cancels instance-to-instance variation that a ratio of medians keeps.
 */
export function summarize(points: readonly SweepPoint[]): SweepSummary {
  const groups = new Map<string, SweepPoint[]>();
  for (const point of points) {
    const id = `${point.series}|${point.n}`;
    const group = groups.get(id);
    if (group) group.push(point);
    else groups.set(id, [point]);
  }

  const summaries: SeriesSummary[] = [...groups.values()].map((group) => {
    const ops = createOpCounts();
    for (const kind of OP_KINDS) ops[kind] = median(group.map((p) => p.ops[kind]));
    const first = group[0];
    return {
      series: first.series,
      n: first.n,
      m: median(group.map((p) => p.m)),
      instances: group.length,
      params: first.params,
      totalOps: median(group.map((p) => p.totalOps)),
      timeMs: median(group.map((p) => p.timeMs)),
      ops,
      allCorrect: group.every((p) => p.correct),
    };
  });
  summaries.sort((a, b) => a.n - b.n || a.series.localeCompare(b.series));

  const baseline = new Map<string, SweepPoint>();
  for (const point of points) if (point.series === "dijkstra") baseline.set(`${point.n}|${point.seed}`, point);

  const ratioGroups = new Map<string, { series: RatioPoint["series"]; n: number; ops: number[]; time: number[] }>();
  for (const point of points) {
    if (point.series === "dijkstra") continue;
    const base = baseline.get(`${point.n}|${point.seed}`);
    if (!base) continue;
    const id = `${point.series}|${point.n}`;
    let group = ratioGroups.get(id);
    if (!group) {
      group = { series: point.series, n: point.n, ops: [], time: [] };
      ratioGroups.set(id, group);
    }
    group.ops.push(point.totalOps / base.totalOps);
    group.time.push(point.timeMs / base.timeMs);
  }
  const ratios: RatioPoint[] = [...ratioGroups.values()]
    .map((g) => ({ series: g.series, n: g.n, opsRatio: median(g.ops), timeRatio: median(g.time) }))
    .sort((a, b) => a.n - b.n || a.series.localeCompare(b.series));

  return { summaries, ratios };
}
