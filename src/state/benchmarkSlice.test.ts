import { describe, expect, it } from "vitest";
import { DEFAULT_SWEEP_CONFIG, type SweepPoint } from "../core/bench/sweep";
import { DEFAULT_GENERATION_PARAMS } from "../core/graph/generate";
import {
  benchmarkReducer,
  DEFAULT_BENCHMARK_FORM,
  estimateRun,
  initialBenchmarkState,
  sanitizeForm,
  toSweepConfig,
  type BenchmarkState,
} from "./benchmarkSlice";

const config = { ...DEFAULT_SWEEP_CONFIG, sizes: [64, 128], seeds: 2 };
const point = (n: number): SweepPoint => ({
  series: "dijkstra",
  n,
  m: 3 * n,
  seed: 1,
  params: null,
  ops: { relax: 1, improve: 0, compare: 0, insert: 0, extract: 0, decreaseKey: 0, scan: 0 },
  totalOps: 1,
  timeMs: 1,
  samplesMs: [1],
  correct: true,
});
const running = (): BenchmarkState =>
  benchmarkReducer(initialBenchmarkState, { type: "run/started", config, at: 1000 });

describe("benchmarkReducer", () => {
  it("starts a run with an empty result set and the instance total", () => {
    const state = running();
    expect(state.status).toBe("running");
    expect(state.runConfig).toBe(config);
    expect(state.progress).toEqual({ completed: 0, total: 4, current: null });
  });

  it("tracks progress, collects points and finishes", () => {
    let state = running();
    state = benchmarkReducer(state, { type: "run/event", at: 1100, event: { type: "instance", n: 128, m: 384, seed: 2, index: 3, total: 4 } });
    expect(state.progress).toEqual({ completed: 3, total: 4, current: { n: 128, seed: 2 } });
    state = benchmarkReducer(state, { type: "run/event", at: 1200, event: { type: "point", point: point(128) } });
    expect(state.points).toHaveLength(1);
    state = benchmarkReducer(state, { type: "run/event", at: 1300, event: { type: "done", elapsedMs: 290 } });
    expect(state.status).toBe("done");
    expect(state.progress.completed).toBe(4);
    expect(state.elapsedMs).toBe(290);
  });

  it("keeps partial results on cancel and records errors", () => {
    let state = benchmarkReducer(running(), { type: "run/event", at: 1200, event: { type: "point", point: point(64) } });
    const cancelled = benchmarkReducer(state, { type: "run/event", at: 1500, event: { type: "cancelled" } });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.points).toHaveLength(1);
    expect(cancelled.elapsedMs).toBe(500);
    state = benchmarkReducer(running(), { type: "run/event", at: 1200, event: { type: "error", message: "boom" } });
    expect(state).toMatchObject({ status: "error", error: "boom" });
  });

  it("ignores stray events after a run has ended", () => {
    const done = benchmarkReducer(running(), { type: "run/event", at: 1, event: { type: "done", elapsedMs: 1 } });
    expect(benchmarkReducer(done, { type: "run/event", at: 2, event: { type: "point", point: point(64) } })).toBe(done);
  });

  it("clears results but keeps the form, and never mid-run", () => {
    const edited = benchmarkReducer(initialBenchmarkState, { type: "form/patch", patch: { seeds: 7 } });
    const done = benchmarkReducer(
      benchmarkReducer(benchmarkReducer(edited, { type: "run/started", config, at: 0 }), {
        type: "run/event",
        at: 1,
        event: { type: "point", point: point(64) },
      }),
      { type: "run/event", at: 2, event: { type: "done", elapsedMs: 2 } },
    );
    const cleared = benchmarkReducer(done, { type: "results/clear" });
    expect(cleared.points).toEqual([]);
    expect(cleared.status).toBe("idle");
    expect(cleared.form.seeds).toBe(7);
    const mid = running();
    expect(benchmarkReducer(mid, { type: "results/clear" })).toBe(mid);
  });
});

describe("form → sweep config", () => {
  it("clamps nonsense to a runnable sweep", () => {
    const f = sanitizeForm({ ...DEFAULT_BENCHMARK_FORM, minN: 4, maxN: 2, seeds: 0, repeats: 99, density: NaN });
    expect(f.minN).toBe(16);
    expect(f.maxN).toBe(16);
    expect(f.seeds).toBe(1);
    expect(f.repeats).toBe(10);
    expect(f.density).toBe(3);
  });

  it("uses the studio's weights, and its k/t only for the overlay", () => {
    const generation = { ...DEFAULT_GENERATION_PARAMS, weightMin: 0, weightMax: 5, sparsity: 0.7 };
    const plain = toSweepConfig({ ...DEFAULT_BENCHMARK_FORM, minN: 1024, maxN: 8192 }, generation, { k: 4, t: 3 });
    expect(plain.sizes).toEqual([1024, 2048, 4096, 8192]);
    expect(plain).toMatchObject({ weightMin: 0, weightMax: 5, sparsity: 0.7, fixedParams: null });
    const overlay = toSweepConfig({ ...DEFAULT_BENCHMARK_FORM, overlayStudio: true }, generation, { k: 4, t: 3 });
    expect(overlay.fixedParams).toEqual({ k: 4, t: 3 });
  });

  it("estimates runs exactly and time roughly", () => {
    const sweep = { ...DEFAULT_SWEEP_CONFIG, sizes: [1000, 2000], seeds: 3, warmup: 1, repeats: 3, fixedParams: null };
    const { runs, seconds } = estimateRun(sweep);
    expect(runs).toBe(2 * 3 * 2 * 4);
    expect(seconds).toBeCloseTo((1000 + 2000) * 3 * 2 * 4 * 9e-6, 6);
    expect(estimateRun({ ...sweep, fixedParams: { k: 2, t: 2 } }).runs).toBe(2 * 3 * 3 * 4);
  });
});

describe("importing results", () => {
  it("shows a file's points as a finished run and remembers where they came from", () => {
    const points = [point(64), { ...point(64), seed: 2 }, point(128)];
    const state = benchmarkReducer(initialBenchmarkState, {
      type: "results/imported",
      name: "native.json",
      config: { ...config, engine: "native-cpp" },
      points,
    });
    expect(state.status).toBe("done");
    expect(state.points).toBe(points);
    expect(state.progress).toEqual({ completed: 3, total: 3, current: null });
    expect(state.source).toEqual({ kind: "imported", name: "native.json", engine: "native-cpp" });
  });

  it("never replaces a run in progress, and a new run is live again", () => {
    const mid = running();
    expect(benchmarkReducer(mid, { type: "results/imported", name: "x", config, points: [point(64)] })).toBe(mid);
    const imported = benchmarkReducer(initialBenchmarkState, { type: "results/imported", name: "x", config, points: [point(64)] });
    expect(benchmarkReducer(imported, { type: "run/started", config, at: 0 }).source).toEqual({ kind: "live" });
  });
});
