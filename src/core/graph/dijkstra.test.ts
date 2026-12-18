import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runTrace } from "../algorithm/runTrace";
import { DISCONNECTED_GRAPH, TRACE_NOTE_DISTANCES, TRACE_NOTE_GRAPH } from "../testing/fixtures";
import { buildAdjacency } from "./adjacency";
import { dijkstra, shortestPathTree } from "./dijkstra";
import { parseGraphJson } from "./io";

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

describe("shortestPathTree", () => {
  const tree = (topology: typeof TRACE_NOTE_GRAPH) => shortestPathTree(topology, buildAdjacency(topology));

  it("breaks the f tie by hop count: s→a→c→f, not s→a→d→g→f", () => {
    const { distances, predecessors, predecessorEdges } = tree(TRACE_NOTE_GRAPH);
    expect(distances).toEqual([...TRACE_NOTE_DISTANCES]);
    expect(predecessors).toEqual([-1, 0, 0, 1, 1, 2, 3, 4]);
    expect(predecessorEdges).toEqual([-1, 0, 1, 2, 3, 6, 4, 5]);
  });

  it("leaves unreachable vertices out of the tree", () => {
    const { predecessors, predecessorEdges } = tree(DISCONNECTED_GRAPH);
    expect(predecessors).toEqual([-1, 0, 1, -1]);
    expect(predecessorEdges).toEqual([-1, 0, 1, -1]);
  });

  it("prefers the lower predecessor id, then the lower edge index, on a full tie", () => {
    const topology = {
      order: 4,
      source: 0,
      edges: [
        { u: 0, v: 2, w: 1 },
        { u: 0, v: 1, w: 1 },
        { u: 2, v: 3, w: 1 },
        { u: 1, v: 3, w: 1 },
        { u: 1, v: 3, w: 1 },
      ],
    };
    const { predecessors, predecessorEdges } = tree(topology);
    expect(predecessors[3]).toBe(1);
    expect(predecessorEdges[3]).toBe(3);
  });

  it("takes zero-weight edges in hop order", () => {
    const topology = { order: 3, source: 0, edges: [{ u: 1, v: 2, w: 0 }, { u: 0, v: 2, w: 1 }, { u: 0, v: 1, w: 1 }] };
    expect(tree(topology).predecessors).toEqual([-1, 0, 0]);
  });

  describe.each(readdirSync("graphs").filter((name) => name.endsWith(".json")))("on graphs/%s", (name) => {
    const graph = parseGraphJson(readFileSync(`graphs/${name}`, "utf8"));
    const { topology } = graph.document;
    const result = tree(topology);

    it("matches the dijkstra oracle's distances", () => {
      expect(result.distances).toEqual(dijkstra(topology, buildAdjacency(topology)));
    });

    it("is the tree BMSSP ends with", () => {
      const trace = runTrace(topology, { params: graph.algorithm });
      expect(trace.correct).toBe(true);
      const final = trace.steps.at(-1);
      expect(final?.predecessors).toEqual(result.predecessors);
    });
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
