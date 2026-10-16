import { OP_KINDS } from "../metrics/OpCounts";
import { summarize } from "./aggregate";
import type { SweepConfig, SweepPoint } from "./sweep";
import { fitTrend } from "./trend";

const CSV_HEADER = [
  "series",
  "n",
  "m",
  "seed",
  "k",
  "t",
  "total_ops",
  ...OP_KINDS.map((kind) => `ops_${kind}`),
  "time_ms_median",
  "time_ms_samples",
  "correct",
];

/** One row per (series, instance) — the raw measurements, for spreadsheets and notebooks. */
export function pointsToCsv(points: readonly SweepPoint[]): string {
  const rows = points.map((p) =>
    [
      p.series,
      p.n,
      p.m,
      p.seed,
      p.params?.k ?? "",
      p.params?.t ?? "",
      p.totalOps,
      ...OP_KINDS.map((kind) => p.ops[kind]),
      p.timeMs.toFixed(4),
      // Samples share one cell, separated by spaces, so the column count is fixed.
      p.samplesMs.map((s) => s.toFixed(4)).join(" "),
      p.correct,
    ].join(","),
  );
  return [CSV_HEADER.join(","), ...rows].join("\n") + "\n";
}

/** Everything needed to reproduce and re-analyse a run: inputs, raw points, derived results. */
export function sweepToJson(config: SweepConfig, points: readonly SweepPoint[]): string {
  const { summaries, ratios } = summarize(points);
  const paper = ratios.filter((r) => r.series === "bmssp");
  return JSON.stringify(
    {
      format: "bmssp-tracer/benchmark@1",
      config,
      points,
      summaries,
      ratios,
      trends: {
        ops: fitTrend(paper.map((r) => ({ n: r.n, ratio: r.opsRatio }))),
        time: fitTrend(paper.map((r) => ({ n: r.n, ratio: r.timeRatio }))),
      },
    },
    (_key, value: unknown) => (typeof value === "number" && !Number.isFinite(value) ? null : value),
    2,
  );
}
