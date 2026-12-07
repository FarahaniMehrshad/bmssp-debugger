import { findLayoutConflicts } from "../core/graph/geometry";
import { describe, expect, it } from "vitest";
import { createInitialWorkspace, defaultEdgeWeight, workspaceReducer } from "./workspaceSlice";

const base = createInitialWorkspace();

describe("workspaceReducer", () => {
  it("starts with a laid-out instance matching the generation params", () => {
    expect(base.document.topology.order).toBe(base.generation.order);
    expect(base.document.positions).toHaveLength(base.generation.order);
    expect(base.document.positions.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
  });

  it("patches generation params without touching the instance", () => {
    const next = workspaceReducer(base, { type: "generation/patch", patch: { order: 9 } });
    expect(next.generation.order).toBe(9);
    expect(next.document).toBe(base.document);
  });

  it("regenerates only when asked", () => {
    const patched = workspaceReducer(base, { type: "generation/patch", patch: { order: 9 } });
    const regenerated = workspaceReducer(patched, { type: "graph/regenerate" });
    expect(regenerated.document.topology.order).toBe(9);
    expect(regenerated.document.positions).toHaveLength(9);
  });

  it("re-lays out without changing the topology", () => {
    const next = workspaceReducer(base, { type: "graph/relayout", seed: 1234 });
    expect(next.document.topology).toBe(base.document.topology);
    expect(next.document.positions).not.toEqual(base.document.positions);
  });

  it("keeps the same state object when an edit is a no-op", () => {
    const existing = base.document.topology.edges[0];
    const next = workspaceReducer(base, {
      type: "edge/add",
      u: existing.u,
      v: existing.v,
      weight: 5,
    });
    expect(next).toBe(base);
  });

  it("applies vertex and edge edits", () => {
    const withVertex = workspaceReducer(base, { type: "vertex/add", at: { x: 1, y: 2 } });
    expect(withVertex.document.topology.order).toBe(base.document.topology.order + 1);

    const withSource = workspaceReducer(base, { type: "vertex/setSource", id: 3 });
    expect(withSource.document.topology.source).toBe(3);

    const withWeight = workspaceReducer(base, { type: "edge/setWeight", index: 0, weight: 42 });
    expect(withWeight.document.topology.edges[0]?.w).toBe(42);

    const withoutEdge = workspaceReducer(base, { type: "edge/remove", index: 0 });
    expect(withoutEdge.document.topology.edges).toHaveLength(
      base.document.topology.edges.length - 1,
    );
  });

  it("patches algorithm params independently of the graph", () => {
    const next = workspaceReducer(base, { type: "algorithm/patch", patch: { k: 5 } });
    expect(next.algorithm).toEqual({ k: 5, t: base.algorithm.t });
    expect(next.document).toBe(base.document);
  });

  it("imports a document and aligns generation n/m/source with it", () => {
    const document = {
      topology: { order: 5, source: 2, edges: [{ u: 2, v: 3, w: 1 }] },
      positions: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
        { x: 3, y: 0 },
        { x: 4, y: 0 },
      ],
    };
    const next = workspaceReducer(base, {
      type: "graph/import",
      document,
      algorithm: { k: 4 },
    });
    expect(next.document.topology).toEqual(document.topology);
    // Five vertices one unit apart hide each other, so the import spreads them out.
    expect(findLayoutConflicts(next.document.topology, next.document.positions)).toEqual([]);
    expect(next.generation.order).toBe(5);
    expect(next.generation.size).toBe(1);
    expect(next.generation.source).toBe(2);
    expect(next.algorithm.k).toBe(4);
    expect(next.algorithm.l).toBeUndefined();
  });

  it("keeps an imported drawing that is already readable, and repairs edits that would hide a weight", () => {
    const document = {
      topology: { order: 3, source: 0, edges: [{ u: 0, v: 1, w: 1 }, { u: 1, v: 2, w: 2 }] },
      positions: [
        { x: 100, y: 100 },
        { x: 400, y: 100 },
        { x: 700, y: 100 },
      ],
    };
    const imported = workspaceReducer(base, { type: "graph/import", document });
    expect(imported.document).toBe(document);
    // 0→2 runs straight under vertex 1, so adding it moves something.
    const edited = workspaceReducer(imported, { type: "edge/add", u: 0, v: 2, weight: 7 });
    expect(edited.document.topology.edges).toHaveLength(3);
    expect(findLayoutConflicts(edited.document.topology, edited.document.positions)).toEqual([]);
    // Dragging is the user's call and is never undone.
    const dragged = workspaceReducer(imported, { type: "vertex/move", id: 2, to: { x: 401, y: 100 } });
    expect(dragged.document.positions[2]).toEqual({ x: 401, y: 100 });
  });

  it("clears a custom L when an imported algorithm block leaves it automatic", () => {
    const custom = workspaceReducer(base, { type: "algorithm/patch", patch: { l: 4 } });
    const next = workspaceReducer(custom, {
      type: "graph/import",
      document: custom.document,
      algorithm: { k: custom.algorithm.k, t: custom.algorithm.t, l: null },
    });
    expect(next.algorithm.l).toBeNull();
  });
});

describe("defaultEdgeWeight", () => {
  it("is the midpoint of the generator's weight range", () => {
    expect(defaultEdgeWeight({ ...base.generation, weightMin: 2, weightMax: 10 })).toBe(6);
  });
});
