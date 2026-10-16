import type { BmsspParameters } from "../algorithm/ExecutionContext";
import { solve, solveDijkstra, type RunOptions } from "../algorithm/runTrace";
import { buildAdjacency } from "../graph/adjacency";
import { DEFAULT_GENERATION_PARAMS, generateTopology, type GenerationParams } from "../graph/generate";
import type { GraphTopology } from "../graph/types";
import { createOpCounts, totalOps, type OpCounts } from "../metrics/OpCounts";
import { paperParameters } from "./params";

export type SeriesId = "dijkstra" | "bmssp" | "bmssp-fixed";

export const SERIES_LABELS: Readonly<Record<SeriesId, string>> = {
  dijkstra: "Dijkstra (binary heap)",
  bmssp: "BMSSP (paper k, t)",
  "bmssp-fixed": "BMSSP (studio k, t)",
};

export interface SweepConfig {
  /** Vertex counts to run, smallest first. */
  readonly sizes: readonly number[];
  /** Edges per vertex: m = round(density · n). */
  readonly density: number;
  /** Independent random instances per size. */
  readonly seeds: number;
  /**
   * Untimed runs of every series on a small graph before the first size, so
   * the JIT has compiled the hot paths before anything is timed. Without it
   * the smallest size is measured cold (a 7.9× time ratio at n = 1k, vs 3.6×
   * at 2k, in the first sweep).
   */
  readonly jitWarmup: number;
  /** Untimed runs per series on each instance before measuring it. */
  readonly warmup: number;
  /** Timed runs per series and instance; the median is reported. */
  readonly repeats: number;
  readonly weightMin: number;
  readonly weightMax: number;
  readonly sparsity: number;
  /** Also run BMSSP with these fixed parameters (e.g. the studio's). */
  readonly fixedParams: BmsspParameters | null;
}

export const DEFAULT_SWEEP_CONFIG: SweepConfig = {
  sizes: [1024, 2048, 4096, 8192, 16384, 32768, 65536, 131072],
  density: 3,
  seeds: 3,
  jitWarmup: 5,
  warmup: 1,
  repeats: 3,
  weightMin: DEFAULT_GENERATION_PARAMS.weightMin,
  weightMax: DEFAULT_GENERATION_PARAMS.weightMax,
  sparsity: DEFAULT_GENERATION_PARAMS.sparsity,
  fixedParams: null,
};

export interface SweepPoint {
  readonly series: SeriesId;
  readonly n: number;
  readonly m: number;
  readonly seed: number;
  /** BMSSP parameters used; null for Dijkstra. */
  readonly params: BmsspParameters | null;
  readonly ops: Readonly<OpCounts>;
  readonly totalOps: number;
  /** Median wall-clock of the timed runs, in milliseconds. */
  readonly timeMs: number;
  /** Every timed run, for spread. */
  readonly samplesMs: readonly number[];
  /** Distances agree with Dijkstra on this instance (always true for Dijkstra). */
  readonly correct: boolean;
}

export type SweepEvent =
  | {
      readonly type: "instance";
      readonly n: number;
      readonly m: number;
      readonly seed: number;
      /** 0-based index of this instance among `total`. */
      readonly index: number;
      readonly total: number;
    }
  | { readonly type: "point"; readonly point: SweepPoint }
  | { readonly type: "done"; readonly elapsedMs: number };

const DISTANCE_TOLERANCE = 1e-9;

interface Series {
  readonly id: SeriesId;
  readonly params: BmsspParameters | null;
  readonly run: (topology: GraphTopology, options: RunOptions) => number[];
}

/**
 * Runs the benchmark one instance at a time, yielding progress and one point
 * per (series, instance). A generator so it can be driven step by step — by a
 * Web Worker that yields to its message loop between points (cancellation),
 * or synchronously by tests.
 *
 * Fairness: graph generation and the adjacency index are built once per
 * instance and excluded from timing; series are interleaved within every
 * repeat so slow drift (thermal, GC) hits them equally; op counts come from
 * the same runs that are timed and must agree across repeats.
 */
export function* runSweep(
  config: SweepConfig,
  clock: () => number = () => performance.now(),
): Generator<SweepEvent, void, undefined> {
  const started = clock();
  const total = config.sizes.length * config.seeds;
  let index = 0;

  if (config.jitWarmup > 0 && config.sizes.length > 0) {
    const n = Math.min(2048, config.sizes[0]);
    const topology = generateTopology({ ...instanceParams(config, n, 0), seed: 0x5eed });
    const adjacency = buildAdjacency(topology);
    const series = seriesFor(config, n);
    for (let w = 0; w < config.jitWarmup; w++) for (const s of series) s.run(topology, { adjacency });
  }

  for (const n of config.sizes) {
    const series = seriesFor(config, n);

    for (let seed = 1; seed <= config.seeds; seed++) {
      const params = instanceParams(config, n, seed);
      yield { type: "instance", n, m: params.size, seed, index, total };
      index++;

      const topology = generateTopology(params);
      const adjacency = buildAdjacency(topology);

      for (const s of series) {
        for (let w = 0; w < config.warmup; w++) s.run(topology, { adjacency });
      }

      const samples = series.map(() => [] as number[]);
      const counts: (OpCounts | null)[] = series.map(() => null);
      const distances: (number[] | null)[] = series.map(() => null);
      const repeats = Math.max(1, config.repeats);
      for (let r = 0; r < repeats; r++) {
        series.forEach((s, i) => {
          const ops = createOpCounts();
          const before = clock();
          const result = s.run(topology, { adjacency, ops });
          samples[i].push(clock() - before);
          const first = counts[i];
          if (first === null) {
            counts[i] = ops;
            distances[i] = result;
          } else if (totalOps(first) !== totalOps(ops)) {
            throw new Error(`${s.id} op counts differ between repeats at n=${n}, seed=${seed}`);
          }
        });
      }

      const reference = distances[0] as number[];
      for (let i = 0; i < series.length; i++) {
        const s = series[i];
        const ops = counts[i] as OpCounts;
        yield {
          type: "point",
          point: {
            series: s.id,
            n,
            m: topology.edges.length,
            seed,
            params: s.params,
            ops,
            totalOps: totalOps(ops),
            timeMs: median(samples[i]),
            samplesMs: samples[i],
            correct: sameDistances(reference, distances[i] as number[]),
          },
        };
      }
    }
  }
  yield { type: "done", elapsedMs: clock() - started };
}

function seriesFor(config: SweepConfig, n: number): Series[] {
  const paper = paperParameters(n);
  const series: Series[] = [
    { id: "dijkstra", params: null, run: (g, o) => solveDijkstra(g, o) },
    { id: "bmssp", params: paper, run: (g, o) => solve(g, { ...o, params: paper }) },
  ];
  if (config.fixedParams) {
    const fixed = config.fixedParams;
    series.push({ id: "bmssp-fixed", params: fixed, run: (g, o) => solve(g, { ...o, params: fixed }) });
  }
  return series;
}

/** Generator inputs for one instance: m = density · n, never below a spanning tree. */
export function instanceParams(config: SweepConfig, n: number, seed: number): GenerationParams {
  return {
    order: n,
    size: Math.max(n - 1, Math.round(config.density * n)),
    seed,
    source: 0,
    weightMin: config.weightMin,
    weightMax: config.weightMax,
    sparsity: config.sparsity,
  };
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function sameDistances(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (x === y) continue;
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x - y) > DISTANCE_TOLERANCE) return false;
  }
  return true;
}
