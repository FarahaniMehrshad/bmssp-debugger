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

export interface ImportedSweep {
  readonly config: SweepConfig & { readonly engine?: string; readonly compiler?: string };
  readonly points: readonly SweepPoint[];
}

const SERIES_IDS = new Set(["dijkstra", "bmssp", "bmssp-fixed"]);

/**
 * Reads a `bmssp-tracer/benchmark@1` file — exported from this app or written
 * by the native engine — and checks every point's shape, so a malformed file
 * fails here with a message instead of deep inside a chart.
 */
export function parseSweepJson(text: string): ImportedSweep {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("not a JSON file");
  }
  const doc = raw as { format?: unknown; config?: unknown; points?: unknown };
  if (doc.format !== "bmssp-tracer/benchmark@1") throw new Error("not a BMSSP benchmark file (unknown format)");
  if (typeof doc.config !== "object" || doc.config === null) throw new Error("missing config");
  if (!Array.isArray(doc.points) || doc.points.length === 0) throw new Error("no points in file");

  const points = doc.points.map((p: unknown, i: number): SweepPoint => {
    const q = p as Record<string, unknown>;
    const fail = (what: string): never => {
      throw new Error(`point ${i + 1}: ${what}`);
    };
    if (typeof q.series !== "string" || !SERIES_IDS.has(q.series)) fail("unknown series");
    for (const field of ["n", "m", "seed", "totalOps", "timeMs"]) {
      if (typeof q[field] !== "number" || !Number.isFinite(q[field])) fail(`bad ${field}`);
    }
    const ops = q.ops as Record<string, unknown> | undefined;
    if (!ops || OP_KINDS.some((kind) => typeof ops[kind] !== "number")) fail("bad ops");
    if (!Array.isArray(q.samplesMs)) fail("bad samplesMs");
    return {
      series: q.series as SweepPoint["series"],
      n: q.n as number,
      m: q.m as number,
      seed: q.seed as number,
      params: (q.params as SweepPoint["params"]) ?? null,
      ops: ops as unknown as SweepPoint["ops"],
      totalOps: q.totalOps as number,
      timeMs: q.timeMs as number,
      samplesMs: q.samplesMs as number[],
      correct: q.correct === true,
    };
  });
  return { config: doc.config as ImportedSweep["config"], points };
}
