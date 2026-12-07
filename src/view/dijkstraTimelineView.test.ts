import { describe, expect, it } from "vitest";
import { runDijkstraTrace } from "../core/algorithm/runTrace";
import { generateTopology, DEFAULT_GENERATION_PARAMS } from "../core/graph/generate";
import { TRACE_NOTE_GRAPH } from "../core/testing/fixtures";
import type { Trace } from "../core/trace/types";
import { callAtStep, neighbourCall, type CallTimeline } from "./callTraceView";
import { buildDijkstraTimeline, DIJKSTRA_COLORS } from "./dijkstraTimelineView";

const trace = runDijkstraTrace(TRACE_NOTE_GRAPH);
const timeline = buildDijkstraTimeline(trace);

const linesIn = (run: Trace, line: number) => run.steps.filter((s) => s.line === line).length;

function call(t: CallTimeline, id: number) {
  const found = t.calls[id];
  if (!found) throw new Error(`no call ${id}`);
  return found;
}

function checkStructure(run: Trace) {
  const t = buildDijkstraTimeline(run);
  const root = call(t, 0);
  expect(root.firstStep).toBe(0);
  expect(root.lastStep).toBe(run.steps.length - 1);

  // The second row tiles the run exactly: init, one bar per iteration, exit.
  let next = 0;
  for (const id of root.children) {
    const phase = call(t, id);
    expect(phase.depth).toBe(1);
    expect(phase.firstStep).toBe(next);
    next = phase.lastStep + 1;
  }
  expect(next).toBe(run.steps.length);

  const iterations = t.calls.filter((c) => c.color === DIJKSTRA_COLORS.iteration);
  expect(iterations).toHaveLength(linesIn(run, 5));

  // One edge bar per relaxation, nested inside its iteration, back to back.
  const edges = t.calls.filter((c) => c.kind === "edge");
  expect(edges).toHaveLength(linesIn(run, 7));
  expect(edges.filter((e) => e.color === DIJKSTRA_COLORS.inserted)).toHaveLength(linesIn(run, 11));
  expect(edges.filter((e) => e.color === DIJKSTRA_COLORS.decreased)).toHaveLength(linesIn(run, 13));
  for (const edge of edges) {
    const parent = call(t, edge.parent ?? -1);
    expect(edge.depth).toBe(2);
    expect(edge.firstStep).toBeGreaterThanOrEqual(parent.firstStep);
    expect(edge.lastStep).toBeLessThanOrEqual(parent.lastStep);
    expect(run.steps[edge.firstStep]?.line).toBe(7);
  }
}

describe("buildDijkstraTimeline", () => {
  it("has a run row, an iteration row and an edge row", () => {
    expect(timeline.rowLabels).toEqual(["run", "iter", "edge"]);
    expect(timeline.totalSteps).toBe(trace.steps.length);
    expect(call(timeline, 0).callLabel).toBe("Dijkstra(s=A)");
    expect(call(timeline, 0).returnLabel).toBe("8 settled");
  });

  it("tiles and nests correctly on the trace-note graph and generated graphs", () => {
    checkStructure(trace);
    for (let seed = 1; seed <= 10; seed++) {
      const topology = generateTopology({
        ...DEFAULT_GENERATION_PARAMS,
        order: 10 + seed,
        size: 20 + 3 * seed,
        seed,
      });
      checkStructure(runDijkstraTrace(topology));
    }
  });

  it("labels iterations by the vertex extracted and snapshots up to the next loop test", () => {
    const first = call(timeline, call(timeline, 0).children[1] ?? -1);
    expect(first.callLabel).toBe("#1 ExtractMin → ⟨A, 0⟩");
    expect(first.shortLabel).toBe("A");
    expect(first.returnLabel).toBe("2 edges, 2 improved");
    expect(trace.steps[first.afterStep]?.line).toBe(4);
    expect(trace.steps[first.afterStep]?.settled).toContain(0);
  });

  it("describes each relaxation and its outcome", () => {
    const edges = timeline.calls.filter((c) => c.kind === "edge");
    expect(edges[0]?.callLabel).toBe("A→B (w=2)");
    expect(edges[0]?.returnLabel).toBe("2 < d̂[B] = ∞ · H.Insert");
    expect(edges[0]?.shortLabel).toBe("→B");
    const unchanged = edges.filter((e) => e.color === DIJKSTRA_COLORS.unchanged);
    for (const e of unchanged) expect(e.returnLabel).toMatch(/no change$/);
  });

  it("works with the shared selection helpers", () => {
    const edgeStep = trace.steps.find((s) => s.line === 9);
    expect(callAtStep(timeline, edgeStep?.index ?? -1)?.kind).toBe("edge");
    const firstIteration = call(timeline, 0).children[1] ?? -1;
    expect(neighbourCall(timeline, firstIteration, "child")).toBe(call(timeline, firstIteration).children[0]);
    expect(neighbourCall(timeline, firstIteration, "parent")).toBe(0);
  });

  it("is empty for an empty trace", () => {
    expect(buildDijkstraTimeline({ ...trace, steps: [], frames: [] }).calls).toEqual([]);
  });
});
