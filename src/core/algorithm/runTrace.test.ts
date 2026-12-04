import { describe, expect, it } from "vitest";
import { buildAdjacency } from "../graph/adjacency";
import { dijkstra } from "../graph/dijkstra";
import { generateTopology, DEFAULT_GENERATION_PARAMS } from "../graph/generate";
import { DISCONNECTED_GRAPH, TRACE_NOTE_DISTANCES, TRACE_NOTE_GRAPH } from "../testing/fixtures";
import { runTrace, solve } from "./runTrace";
import { resolveTopLevel, topLevelFor } from "./ExecutionContext";

describe("runTrace", () => {
  it("reproduces the hand-verified 8-vertex trace note distances (k=2, t=1)", () => {
    const trace = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } });
    expect(trace.correct).toBe(true);
    expect(trace.truncated).toBe(false);
    expect([...trace.distances]).toEqual([...TRACE_NOTE_DISTANCES]);
    // ⌈log₂ 8 / 1⌉ = 3, the setting the trace note switched to so that the
    // recursion actually branches instead of collapsing into one level.
    expect(trace.params.topLevel).toBe(3);
    expect(trace.frames[0]?.args.level).toBe(3);
  });

  it("starts BMSSP at a caller-supplied level", () => {
    const trace = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1, l: 4 } });
    expect(trace.correct).toBe(true);
    expect(trace.params.topLevel).toBe(4);
    expect(trace.frames[0]?.args.level).toBe(4);
  });

  it("exercises every procedure on that instance", () => {
    const trace = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } });
    const used = new Set(trace.frames.map((f) => f.algorithm));
    expect([...used].sort()).toEqual(["BMSSP", "BaseCase", "FindPivots"]);
    expect(trace.frames.some((f) => f.status === "partial")).toBe(true);
  });

  it("agrees with Dijkstra across randomly generated instances", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const topology = generateTopology({
        ...DEFAULT_GENERATION_PARAMS,
        order: 6 + (seed % 15),
        size: 12 + (seed % 30),
        seed,
      });
      const trace = runTrace(topology, { params: { k: 2 + (seed % 3), t: 1 + (seed % 2) } });
      expect({ seed, correct: trace.correct, truncated: trace.truncated }).toEqual({
        seed,
        correct: true,
        truncated: false,
      });
    }
  });

  it("leaves unreachable vertices at infinity", () => {
    const trace = runTrace(DISCONNECTED_GRAPH, { params: { k: 2, t: 1 } });
    expect(trace.distances[3]).toBe(Infinity);
    expect(trace.correct).toBe(true);
  });

  it("marks a run that blows the step budget as truncated but still usable", () => {
    const trace = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 }, maxSteps: 25 });
    expect(trace.truncated).toBe(true);
    expect(trace.correct).toBe(false);
    expect(trace.steps).toHaveLength(25);
    expect(trace.frames.every((f) => f.status !== "running")).toBe(true);
  });

  it("emits a step for every recorded frame and keeps the stack consistent", () => {
    const trace = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } });
    for (const step of trace.steps) {
      expect(step.stack.length).toBeGreaterThan(0);
      expect(step.stack[step.stack.length - 1]).toBe(step.frameId);
      expect(trace.frames[step.frameId]?.algorithm).toBe(step.algorithm);
    }
    for (const frame of trace.frames) {
      expect(frame.end).toBeGreaterThanOrEqual(frame.start);
    }
  });
});

describe("solve", () => {
  it("produces the same labels as the traced run, without recording anything", () => {
    for (let seed = 1; seed <= 15; seed++) {
      const topology = generateTopology({ ...DEFAULT_GENERATION_PARAMS, order: 10, size: 18, seed });
      const traced = runTrace(topology, { params: { k: 3, t: 2 } });
      const headless = solve(topology, { params: { k: 3, t: 2 } });
      expect(headless).toEqual([...traced.distances]);
      expect(headless).toEqual(dijkstra(topology, buildAdjacency(topology)));
    }
  });
});

describe("ties (Assumption 2.1)", () => {
  const solveMatchesOracle = (topology: ReturnType<typeof generateTopology>, k: number, t: number) =>
    expect(solve(topology, { params: { k, t } })).toEqual(dijkstra(topology, buildAdjacency(topology)));

  it("does not drop vertices when a Pull's separator ties the pulled lengths", () => {
    // Smallest instance that failed with numeric bounds: D held three keys at
    // length 22 with M = 2, the separator came back as 22, and the two pulled
    // vertices were never re-queued — leaving a descendant at ∞.
    const topology = generateTopology({ ...DEFAULT_GENERATION_PARAMS, order: 10, size: 12, seed: 62 });
    const trace = runTrace(topology, { params: { k: 2, t: 1 } });
    expect(trace.correct).toBe(true);
    expect(trace.distances[7]).toBe(39);
  });

  it("stays correct on large instances, where equal lengths are everywhere", () => {
    const topology = generateTopology({ ...DEFAULT_GENERATION_PARAMS, order: 2000, size: 6000, seed: 1 });
    solveMatchesOracle(topology, 2, 4);
    solveMatchesOracle(topology, 3, 2);
  });

  it("stays correct with zero-weight edges and all-equal weights", () => {
    for (let seed = 1; seed <= 40; seed++) {
      for (const [weightMin, weightMax] of [[0, 0], [0, 2], [1, 1]] as const) {
        const topology = generateTopology({
          ...DEFAULT_GENERATION_PARAMS,
          order: 12 + seed,
          size: 2 * (12 + seed),
          seed,
          weightMin,
          weightMax,
        });
        solveMatchesOracle(topology, 2, 1);
      }
    }
  });
});

describe("topLevelFor", () => {
  it("never drops below one level", () => {
    expect(topLevelFor(1, 4)).toBe(1);
    expect(topLevelFor(2, 1)).toBe(1);
    expect(topLevelFor(8, 1)).toBe(3);
    expect(topLevelFor(16, 2)).toBe(2);
  });

  it("uses a caller-supplied L and otherwise the formula", () => {
    expect(resolveTopLevel(16, { t: 2 })).toBe(2);
    expect(resolveTopLevel(16, { t: 2, l: null })).toBe(2);
    expect(resolveTopLevel(16, { t: 2, l: 5 })).toBe(5);
  });
});
