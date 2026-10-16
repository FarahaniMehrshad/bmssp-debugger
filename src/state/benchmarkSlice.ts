import type { BmsspParameters } from "../core/algorithm/ExecutionContext";
import { geometricSizes } from "../core/bench/params";
import { DEFAULT_SWEEP_CONFIG, type SweepConfig, type SweepPoint } from "../core/bench/sweep";
import type { GenerationParams } from "../core/graph/generate";
import type { BenchResponse } from "../workers/bench.worker";

/** What the Benchmark form edits; turned into a `SweepConfig` when a run starts. */
export interface BenchmarkForm {
  readonly minN: number;
  readonly maxN: number;
  readonly perDoubling: number;
  readonly density: number;
  readonly seeds: number;
  readonly warmup: number;
  readonly repeats: number;
  /** Add a BMSSP series with the studio's fixed k and t. */
  readonly overlayStudio: boolean;
}

export const DEFAULT_BENCHMARK_FORM: BenchmarkForm = {
  minN: 1024,
  maxN: 131072,
  perDoubling: 1,
  density: DEFAULT_SWEEP_CONFIG.density,
  seeds: DEFAULT_SWEEP_CONFIG.seeds,
  warmup: DEFAULT_SWEEP_CONFIG.warmup,
  repeats: DEFAULT_SWEEP_CONFIG.repeats,
  overlayStudio: false,
};

export type BenchmarkStatus = "idle" | "running" | "done" | "cancelled" | "error";

/** Where the shown points came from: this browser, or a results file. */
export type BenchmarkSource =
  | { readonly kind: "live" }
  | { readonly kind: "imported"; readonly name: string; readonly engine: string | null };

export interface BenchmarkState {
  readonly form: BenchmarkForm;
  readonly status: BenchmarkStatus;
  /** The configuration of the run whose points are shown. */
  readonly runConfig: SweepConfig | null;
  readonly points: readonly SweepPoint[];
  readonly progress: {
    readonly completed: number;
    readonly total: number;
    readonly current: { readonly n: number; readonly seed: number } | null;
  };
  readonly error: string | null;
  readonly startedAt: number | null;
  readonly elapsedMs: number | null;
  readonly source: BenchmarkSource;
}

export const initialBenchmarkState: BenchmarkState = {
  form: DEFAULT_BENCHMARK_FORM,
  status: "idle",
  runConfig: null,
  points: [],
  progress: { completed: 0, total: 0, current: null },
  error: null,
  startedAt: null,
  elapsedMs: null,
  source: { kind: "live" },
};

export type BenchmarkAction =
  | { readonly type: "form/patch"; readonly patch: Partial<BenchmarkForm> }
  | { readonly type: "run/started"; readonly config: SweepConfig; readonly at: number }
  | { readonly type: "run/event"; readonly event: BenchResponse; readonly at: number }
  | { readonly type: "results/clear" }
  | {
      readonly type: "results/imported";
      readonly name: string;
      readonly config: SweepConfig & { readonly engine?: string };
      readonly points: readonly SweepPoint[];
    };

export function benchmarkReducer(state: BenchmarkState, action: BenchmarkAction): BenchmarkState {
  switch (action.type) {
    case "form/patch":
      return { ...state, form: { ...state.form, ...action.patch } };
    case "run/started":
      return {
        ...state,
        status: "running",
        runConfig: action.config,
        points: [],
        progress: { completed: 0, total: action.config.sizes.length * action.config.seeds, current: null },
        error: null,
        startedAt: action.at,
        elapsedMs: null,
        source: { kind: "live" },
      };
    case "run/event":
      if (state.status !== "running") return state;
      return applyEvent(state, action.event, action.at);
    case "results/clear":
      return state.status === "running" ? state : { ...initialBenchmarkState, form: state.form };
    case "results/imported": {
      if (state.status === "running") return state;
      const instances = new Set(action.points.map((p) => `${p.n}|${p.seed}`)).size;
      return {
        ...state,
        status: "done",
        runConfig: action.config,
        points: action.points,
        progress: { completed: instances, total: instances, current: null },
        error: null,
        startedAt: null,
        elapsedMs: null,
        source: { kind: "imported", name: action.name, engine: action.config.engine ?? null },
      };
    }
    default:
      return state;
  }
}

function applyEvent(state: BenchmarkState, event: BenchResponse, at: number): BenchmarkState {
  const elapsed = state.startedAt === null ? null : at - state.startedAt;
  switch (event.type) {
    case "instance":
      return {
        ...state,
        progress: { completed: event.index, total: event.total, current: { n: event.n, seed: event.seed } },
      };
    case "point":
      return { ...state, points: [...state.points, event.point] };
    case "done":
      return {
        ...state,
        status: "done",
        progress: { ...state.progress, completed: state.progress.total, current: null },
        elapsedMs: event.elapsedMs,
      };
    case "cancelled":
      return { ...state, status: "cancelled", progress: { ...state.progress, current: null }, elapsedMs: elapsed };
    case "error":
      return { ...state, status: "error", error: event.message, progress: { ...state.progress, current: null }, elapsedMs: elapsed };
    default:
      return state;
  }
}

/** Clamps the form to what the sweep can sensibly run. */
export function sanitizeForm(form: BenchmarkForm): BenchmarkForm {
  const int = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(x || lo)));
  const minN = int(form.minN, 16, 1 << 21);
  return {
    ...form,
    minN,
    maxN: int(form.maxN, minN, 1 << 21),
    perDoubling: int(form.perDoubling, 1, 4),
    density: Math.min(16, Math.max(1, Number.isFinite(form.density) ? form.density : 3)),
    seeds: int(form.seeds, 1, 10),
    warmup: int(form.warmup, 0, 5),
    repeats: int(form.repeats, 1, 10),
  };
}

/** The sweep a form describes, using the studio's weights and, for the overlay, its k and t. */
export function toSweepConfig(
  form: BenchmarkForm,
  generation: GenerationParams,
  studioParams: BmsspParameters,
): SweepConfig {
  const f = sanitizeForm(form);
  return {
    ...DEFAULT_SWEEP_CONFIG,
    sizes: geometricSizes(f.minN, f.maxN, f.perDoubling),
    density: f.density,
    seeds: f.seeds,
    warmup: f.warmup,
    repeats: f.repeats,
    weightMin: generation.weightMin,
    weightMax: Math.max(generation.weightMin, generation.weightMax),
    sparsity: generation.sparsity,
    fixedParams: f.overlayStudio ? studioParams : null,
  };
}

/**
 * A rough runtime forecast: ~9 µs per vertex per run, measured for both
 * algorithms at m = 3n in Node. Browsers and densities vary, so it is shown as
 * an order of magnitude, never a promise.
 */
export function estimateRun(config: SweepConfig): { readonly runs: number; readonly seconds: number } {
  const series = config.fixedParams ? 3 : 2;
  const perInstance = series * (config.warmup + config.repeats);
  const vertexRuns = config.sizes.reduce((sum, n) => sum + n * config.seeds * perInstance, 0);
  const densityFactor = config.density / 3;
  return {
    runs: config.sizes.length * config.seeds * perInstance,
    seconds: vertexRuns * 9e-6 * Math.max(0.5, densityFactor),
  };
}
