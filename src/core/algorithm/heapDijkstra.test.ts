import { describe, expect, it } from "vitest";
import { buildAdjacency } from "../graph/adjacency";
import { dijkstra } from "../graph/dijkstra";
import { DEFAULT_GENERATION_PARAMS, generateTopology } from "../graph/generate";
import { LISTINGS } from "../listings/code";
import { createOpCounts } from "../metrics/OpCounts";
import {
  DISCONNECTED_GRAPH,
  TRACE_NOTE_DISTANCES,
  TRACE_NOTE_GRAPH,
} from "../testing/fixtures";
import { runDijkstraTrace, solveDijkstra } from "./runTrace";

describe("heap Dijkstra", () => {
  it("reproduces the hand-verified 8-vertex distances", () => {
    const trace = runDijkstraTrace(TRACE_NOTE_GRAPH);
    expect(trace.correct).toBe(true);
    expect(trace.truncated).toBe(false);
    expect([...trace.distances]).toEqual([...TRACE_NOTE_DISTANCES]);
    expect(trace.params.topLevel).toBe(0);
  });

  it("agrees with the O(n²) oracle across randomly generated instances", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const topology = generateTopology({ ...DEFAULT_GENERATION_PARAMS, order: 30, size: 70, seed });
      const trace = runDijkstraTrace(topology);
      expect(trace.correct).toBe(true);
      expect(solveDijkstra(topology)).toEqual(dijkstra(topology, buildAdjacency(topology)));
    }
  });

  it("leaves unreachable vertices at ∞", () => {
    const trace = runDijkstraTrace(DISCONNECTED_GRAPH);
    expect(trace.correct).toBe(true);
    expect(trace.distances[3]).toBe(Infinity);
  });

  it("records a single flat Dijkstra frame that settles every reachable vertex", () => {
    const trace = runDijkstraTrace(TRACE_NOTE_GRAPH);
    expect(trace.frames).toHaveLength(1);
    const frame = trace.frames[0];
    expect(frame.algorithm).toBe("Dijkstra");
    expect(frame.status).toBe("success");
    expect(frame.ret?.kind === "bounded" && [...frame.ret.complete].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(trace.steps.every((s) => s.algorithm === "Dijkstra")).toBe(true);
    expect(trace.steps.at(-1)?.line).toBe(14);
  });

  it("only emits lines that exist in its listing, with the heap attached", () => {
    const trace = runDijkstraTrace(TRACE_NOTE_GRAPH);
    const lines = new Set(LISTINGS.Dijkstra.lines.map((l) => l.number));
    for (const step of trace.steps) expect(lines.has(step.line)).toBe(true);
    expect(trace.steps.some((s) => s.heap !== null && s.heap.length > 1)).toBe(true);
  });

  it("charges n extractions and one relaxation test per edge out of a reachable vertex", () => {
    const trace = runDijkstraTrace(TRACE_NOTE_GRAPH);
    expect(trace.ops.extract).toBe(TRACE_NOTE_GRAPH.order);
    expect(trace.ops.relax).toBe(TRACE_NOTE_GRAPH.edges.length);
    expect(trace.ops.scan).toBe(0);
    const headless = createOpCounts();
    solveDijkstra(TRACE_NOTE_GRAPH, { ops: headless });
    expect(headless).toEqual(trace.ops);
  });
});
