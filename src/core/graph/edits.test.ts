import { describe, expect, it } from "vitest";
import { addEdge, addVertex, moveVertex, removeEdgeAt, removeVertex, setEdgeWeight, setSource } from "./edits";
import type { GraphDocument } from "./types";

const doc = (): GraphDocument => ({
  topology: {
    order: 3,
    source: 0,
    edges: [
      { u: 0, v: 1, w: 4 },
      { u: 1, v: 2, w: 6 },
    ],
  },
  positions: [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 20, y: 0 },
  ],
});

describe("graph edits", () => {
  it("never mutates the input document", () => {
    const before = doc();
    const snapshot = JSON.stringify(before);
    addVertex(before, { x: 1, y: 1 });
    removeVertex(before, 1);
    addEdge(before, 0, 2, 3);
    setEdgeWeight(before, 0, 99);
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it("adds a vertex with its position", () => {
    const next = addVertex(doc(), { x: 5, y: 5 });
    expect(next.topology.order).toBe(4);
    expect(next.positions[3]).toEqual({ x: 5, y: 5 });
  });

  it("re-indexes edges when a vertex is removed", () => {
    const next = removeVertex(doc(), 0);
    expect(next.topology.order).toBe(2);
    expect(next.topology.edges).toEqual([{ u: 0, v: 1, w: 6 }]);
    expect(next.positions).toHaveLength(2);
  });

  it("moves the source when the source vertex is removed", () => {
    const next = removeVertex(doc(), 0);
    expect(next.topology.source).toBe(0);
    expect(next.topology.source).toBeLessThan(next.topology.order);
  });

  it("refuses to empty the graph", () => {
    const single: GraphDocument = {
      topology: { order: 1, source: 0, edges: [] },
      positions: [{ x: 0, y: 0 }],
    };
    expect(removeVertex(single, 0)).toBe(single);
  });

  it("rejects self-loops and duplicate edges", () => {
    const base = doc();
    expect(addEdge(base, 1, 1, 5)).toBe(base);
    expect(addEdge(base, 0, 1, 5)).toBe(base);
    expect(addEdge(base, 0, 2, 5).topology.edges).toHaveLength(3);
  });

  it("clamps edge weights into range", () => {
    expect(setEdgeWeight(doc(), 0, -10).topology.edges[0]?.w).toBe(0);
    expect(setEdgeWeight(doc(), 0, 5000).topology.edges[0]?.w).toBe(999);
  });

  it("removes an edge by index and ignores bad indices", () => {
    expect(removeEdgeAt(doc(), 1).topology.edges).toHaveLength(1);
    const base = doc();
    expect(removeEdgeAt(base, 7)).toBe(base);
  });

  it("moves a vertex and validates the source", () => {
    expect(moveVertex(doc(), 1, { x: 99, y: 99 }).positions[1]).toEqual({ x: 99, y: 99 });
    expect(setSource(doc(), 2).topology.source).toBe(2);
    const base = doc();
    expect(setSource(base, 9)).toBe(base);
  });
});
