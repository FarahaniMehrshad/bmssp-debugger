import { describe, expect, it } from "vitest";
import { TRACE_NOTE_DISTANCES, TRACE_NOTE_GRAPH } from "../testing/fixtures";
import { buildAdjacency } from "./adjacency";
import { dijkstra } from "./dijkstra";

describe("dijkstra", () => {
  it("matches the trace note distances", () => {
    expect(dijkstra(TRACE_NOTE_GRAPH, buildAdjacency(TRACE_NOTE_GRAPH))).toEqual([
      ...TRACE_NOTE_DISTANCES,
    ]);
  });

  it("reports unreachable vertices as infinite", () => {
    const topology = { order: 3, source: 0, edges: [{ u: 0, v: 1, w: 1 }] };
    expect(dijkstra(topology, buildAdjacency(topology))).toEqual([0, 1, Infinity]);
  });
});

describe("buildAdjacency", () => {
  it("indexes out-edges by tail", () => {
    const { outgoing } = buildAdjacency(TRACE_NOTE_GRAPH);
    expect(outgoing[0]).toEqual([0, 1]);
    expect(outgoing[6]).toEqual([]);
    expect(outgoing).toHaveLength(TRACE_NOTE_GRAPH.order);
  });
});
