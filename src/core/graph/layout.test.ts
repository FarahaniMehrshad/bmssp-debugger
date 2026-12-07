import { describe, expect, it } from "vitest";
import { TRACE_NOTE_GRAPH } from "../testing/fixtures";
import { DEFAULT_GENERATION_PARAMS, generateTopology } from "./generate";
import { findLayoutConflicts, placeEdgeLabels, vertexBox, chipBox, boxesOverlap } from "./geometry";
import { defaultLayout, ForceDirectedLayout, makeReadable } from "./layout";
import type { GraphTopology, Point } from "./types";

describe("findLayoutConflicts", () => {
  const pair: GraphTopology = { order: 2, source: 0, edges: [{ u: 0, v: 1, w: 12 }] };

  it("passes a drawing with room for every vertex and weight", () => {
    expect(findLayoutConflicts(pair, [{ x: 100, y: 100 }, { x: 400, y: 100 }])).toEqual([]);
  });

  it("reports vertices that touch and a chip squeezed against its own endpoints", () => {
    const kinds = findLayoutConflicts(pair, [{ x: 100, y: 100 }, { x: 130, y: 100 }]).map((c) => c.kind);
    expect(kinds).toContain("vertex-vertex");
    expect(kinds).toContain("chip-vertex");
  });

  it("reports an edge that runs under a vertex it does not touch", () => {
    const line: GraphTopology = { order: 3, source: 0, edges: [{ u: 0, v: 2, w: 1 }] };
    const conflicts = findLayoutConflicts(line, [{ x: 100, y: 100 }, { x: 400, y: 104 }, { x: 700, y: 100 }]);
    expect(conflicts).toContainEqual({ kind: "edge-vertex", edge: 0, vertex: 1 });
  });

  it("reports weight chips that overlap each other", () => {
    // Two edges crossing at their midpoints.
    const cross: GraphTopology = { order: 4, source: 0, edges: [{ u: 0, v: 1, w: 3 }, { u: 2, v: 3, w: 4 }] };
    const points: Point[] = [{ x: 100, y: 100 }, { x: 500, y: 500 }, { x: 500, y: 100 }, { x: 100, y: 500 }];
    const labels = placeEdgeLabels(cross, points);
    // The second chip slides along its edge rather than sit on the first.
    expect(boxesOverlap(labels[0].box, labels[1].box)).toBe(false);
    expect(findLayoutConflicts(cross, points)).toEqual([]);
  });
});

describe("placeEdgeLabels", () => {
  it("keeps every chip clear of every vertex footprint when there is room", () => {
    const points = defaultLayout.compute(TRACE_NOTE_GRAPH, { seed: 1 });
    for (const label of placeEdgeLabels(TRACE_NOTE_GRAPH, points)) {
      for (const p of points) expect(boxesOverlap(label.box, vertexBox(p))).toBe(false);
      expect(label.box).toEqual(chipBox(label.center, label.weight));
    }
  });
});

describe("makeReadable", () => {
  it("returns a drawing that already has no conflicts untouched", () => {
    const points = [{ x: 100, y: 100 }, { x: 400, y: 100 }];
    const pair: GraphTopology = { order: 2, source: 0, edges: [{ u: 0, v: 1, w: 5 }] };
    expect(makeReadable(pair, points)).toBe(points);
  });

  it("frees a vertex trapped between the two arcs of a reciprocal pair", () => {
    const lens: GraphTopology = {
      order: 3,
      source: 0,
      edges: [
        { u: 0, v: 2, w: 1 },
        { u: 2, v: 0, w: 9 },
      ],
    };
    const points = [{ x: 100, y: 300 }, { x: 400, y: 300 }, { x: 700, y: 300 }];
    expect(findLayoutConflicts(lens, points).length).toBeGreaterThan(0);
    expect(findLayoutConflicts(lens, makeReadable(lens, points))).toEqual([]);
  });

  it("untangles a drawing where everything sits on one spot", () => {
    const stacked = Array.from({ length: TRACE_NOTE_GRAPH.order }, () => ({ x: 500, y: 350 }));
    expect(findLayoutConflicts(TRACE_NOTE_GRAPH, makeReadable(TRACE_NOTE_GRAPH, stacked))).toEqual([]);
  });
});

describe("ForceDirectedLayout", () => {
  it("always produces a drawing with every vertex and weight visible", () => {
    const cases = [
      [8, 12],
      [24, 40],
      [24, 70],
      [40, 80],
      [60, 120],
    ] as const;
    for (const [order, size] of cases) {
      for (let seed = 1; seed <= 4; seed++) {
        const topology = generateTopology({ ...DEFAULT_GENERATION_PARAMS, order, size, seed });
        const positions = defaultLayout.compute(topology, { seed });
        expect(findLayoutConflicts(topology, positions), `n=${order} m=${size} seed=${seed}`).toEqual([]);
      }
    }
  });

  it("is deterministic for a seed", () => {
    const layout = new ForceDirectedLayout();
    expect(layout.compute(TRACE_NOTE_GRAPH, { seed: 7 })).toEqual(layout.compute(TRACE_NOTE_GRAPH, { seed: 7 }));
  });
});
