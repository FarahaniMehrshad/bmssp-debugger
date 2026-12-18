import { describe, expect, it } from "vitest";
import { runTrace } from "../core/algorithm/runTrace";
import { LISTINGS } from "../core/listings/code";
import { TRACE_NOTE_GRAPH } from "../core/testing/fixtures";
import type { GraphDocument } from "../core/graph/types";
import { buildCallStackRows } from "./callStackView";
import { buildCodeLines } from "./codeView";
import { buildEdgeViews, buildVertexViews, canvasViewBox, pathMarkerId } from "./graphView";
import { palette } from "../styles/palette";
import { placeEdgeLabels } from "../core/graph/geometry";
import { computeHighlights, NO_HIGHLIGHTS } from "./highlights";
import { buildHeapRows, buildInsertedBlocks, buildPrependedBlocks } from "./structureView";
import { buildVariableRows, formatLocal, resolveSymbol } from "./valueFormat";

const trace = runTrace(TRACE_NOTE_GRAPH, { params: { k: 2, t: 1 } });
const document: GraphDocument = {
  topology: TRACE_NOTE_GRAPH,
  positions: TRACE_NOTE_GRAPH.edges.map((_, i) => ({ x: i * 40, y: i * 10 })).concat(
    Array.from({ length: 8 }, (_, i) => ({ x: i * 30, y: 100 })),
  ),
};

const stepOnLine = (algorithm: string, line: number) =>
  trace.steps.find((s) => s.algorithm === algorithm && s.line === line) ?? null;

describe("computeHighlights", () => {
  it("returns empty sets for no step", () => {
    expect(computeHighlights(null)).toBe(NO_HIGHLIGHTS);
  });

  it("collects the paper's sets from the step's focus", () => {
    const step = stepOnLine("FindPivots", 16);
    const highlights = computeHighlights(step);
    expect(highlights.witnesses.size).toBeGreaterThan(0);
    expect(highlights.forest.size).toBeGreaterThan(0);
  });

  it("reads queue membership out of the D snapshot", () => {
    const step = trace.steps.find((s) => s.queue !== null && s.queue.size > 0) ?? null;
    expect(computeHighlights(step).queued.size).toBeGreaterThan(0);
  });
});

describe("buildEdgeViews", () => {
  const views = buildEdgeViews(document, NO_HIGHLIGHTS, null);

  it("emits one view per edge with a drawable path", () => {
    expect(views).toHaveLength(TRACE_NOTE_GRAPH.edges.length);
    expect(views.every((v) => /^M [\d.-]+ [\d.-]+ Q/.test(v.path))).toBe(true);
  });

  it("puts each weight chip where the layout keeps room for it", () => {
    const labels = placeEdgeLabels(document.topology, document.positions);
    views.forEach((view, i) => {
      expect(view.labelX).toBeCloseTo(labels[i].center.x);
      expect(view.chipY + 7).toBeCloseTo(labels[i].center.y);
    });
  });

  it("marks the active edge and animates it", () => {
    const active = buildEdgeViews(document, { ...NO_HIGHLIGHTS, activeEdge: 2 }, null);
    expect(active[2]?.animated).toBe(true);
    expect(active[1]?.animated).toBe(false);
  });

  describe("with path styles", () => {
    const [hue] = palette.pathColors;
    const styles = new Map([
      [0, { color: hue, solid: true }],
      [2, { color: hue, solid: false }],
    ]);
    const colored = buildEdgeViews(document, NO_HIGHLIGHTS, null, styles);

    it("draws a solid tree edge in its branch color with a matching arrowhead", () => {
      expect(colored[0]).toMatchObject({ stroke: hue, dash: "", opacity: 1, marker: `url(#${pathMarkerId(hue)})` });
    });

    it("draws an edge whose head is not complete as a faint dashed ghost", () => {
      expect(colored[2]?.stroke).toBe(hue);
      expect(colored[2]?.dash).not.toBe("");
      expect(colored[2]?.opacity).toBeLessThan(1);
    });

    it("dims the edges outside the tree", () => {
      expect(colored[1]?.stroke).toBe(palette.edgeIdle);
      expect(colored[1]?.opacity).toBeLessThan(1);
      expect(views[1]?.opacity).toBe(1);
    });

    it("keeps a tentative tree edge visible while its head is not complete", () => {
      const predecessors = [-1, 0, -1, 1, -1, -1, -1, -1];
      const tentative = buildEdgeViews(document, NO_HIGHLIGHTS, predecessors, styles);
      expect(tentative[2]).toMatchObject({ stroke: palette.edgeTree, dash: "", opacity: 1 });
      // A complete edge still takes its branch color over the tree highlight.
      expect(tentative[0]).toMatchObject({ stroke: hue, opacity: 1 });
    });

    it("lets the active edge and the witness forest win over path colors", () => {
      const active = buildEdgeViews(document, { ...NO_HIGHLIGHTS, activeEdge: 2, forest: new Set([0]) }, null, styles);
      expect(active[2]).toMatchObject({ stroke: palette.active, dash: "", opacity: 1 });
      expect(active[0]).toMatchObject({ stroke: palette.witness, opacity: 1 });
    });
  });
});

describe("canvasViewBox", () => {
  const topology = { order: 2, source: 0, edges: [{ u: 0, v: 1, w: 4 }] };

  it("is the base frame for a drawing that fits, and widens for one that does not", () => {
    expect(canvasViewBox({ topology, positions: [{ x: 200, y: 300 }, { x: 600, y: 300 }] })).toBe("0 0 1000 700");
    const [x, y, width, height] = canvasViewBox({ topology, positions: [{ x: 200, y: 300 }, { x: 1800, y: 300 }] })
      .split(" ")
      .map(Number);
    expect([x, y, height]).toEqual([0, 0, 700]);
    expect(width).toBeGreaterThan(1800);
  });
});

describe("buildVertexViews", () => {
  it("labels vertices and renders distances only when a step supplies them", () => {
    const bare = buildVertexViews(document, NO_HIGHLIGHTS, null, null);
    expect(bare[0]?.label).toBe("A");
    expect(bare[0]?.distance).toBe("");

    const step = trace.steps[trace.steps.length - 1];
    const withDistances = buildVertexViews(document, NO_HIGHLIGHTS, step.distances, null);
    expect(withDistances[0]?.distance).toBe("0");
    expect(withDistances[5]?.distance).toBe("12");
  });

  it("gives pivots precedence over witnesses", () => {
    const highlights = { ...NO_HIGHLIGHTS, witnesses: new Set([1]), pivots: new Set([1]) };
    const [, vertex] = buildVertexViews(document, highlights, null, null);
    expect(vertex?.stroke).toBe("#f2b544");
  });
});

describe("buildCodeLines", () => {
  it("attaches value chips only to the executing line", () => {
    const step = stepOnLine("BMSSP", 1);
    const lines = buildCodeLines(LISTINGS.BMSSP, step, true, TRACE_NOTE_GRAPH.edges);
    const active = lines.find((l) => l.active);
    expect(active?.number).toBe(1);
    expect(active?.tokens.some((t) => t.chip !== null)).toBe(true);
    expect(lines.filter((l) => l.active)).toHaveLength(1);
    expect(lines.every((l) => l.active || l.tokens.every((t) => t.chip === null))).toBe(true);
  });

  it("withholds values when the reader is looking at another procedure", () => {
    const step = stepOnLine("BMSSP", 1);
    const lines = buildCodeLines(LISTINGS.BaseCase, step, false, TRACE_NOTE_GRAPH.edges);
    expect(lines.every((l) => !l.active)).toBe(true);
    expect(lines.every((l) => l.tokens.every((t) => t.chip === null))).toBe(true);
  });
});

describe("valueFormat", () => {
  it("renders set-valued locals as sets and lists as lists", () => {
    expect(formatLocal([0, 1, 2], "S")).toBe("{A, B, C}  (3)");
    expect(formatLocal([1, 2], "treeSizes")).toBe("[1, 2]");
    expect(formatLocal(3, "u")).toBe("D  (index 3)");
    expect(formatLocal(Infinity, "B")).toBe("∞");
  });

  it("orders the variables panel deterministically", () => {
    const rows = buildVariableRows(stepOnLine("BMSSP", 1));
    expect(rows.map((r) => r.name).slice(0, 3)).toEqual(["l", "B", "S"]);
  });

  it("resolves symbols against the step, and returns null when out of scope", () => {
    const step = stepOnLine("BaseCase", 5);
    expect(step).not.toBeNull();
    if (!step) return;
    expect(resolveSymbol("d̂[u]", step, TRACE_NOTE_GRAPH.edges)).not.toBeNull();
    expect(resolveSymbol("d̂", step, TRACE_NOTE_GRAPH.edges)).toBeNull();
    expect(resolveSymbol("nonsense", step, TRACE_NOTE_GRAPH.edges)).toBeNull();
    expect(resolveSymbol("H", step, TRACE_NOTE_GRAPH.edges)).toBe(String(step.heap?.length));
  });
});

describe("structureView", () => {
  it("labels queue blocks by zone", () => {
    const step = trace.steps.find((s) => (s.queue?.size ?? 0) > 0);
    expect(step).toBeDefined();
    const inserted = buildInsertedBlocks(step?.queue ?? null);
    expect(inserted[0]?.title.startsWith("≤")).toBe(true);
    expect(buildPrependedBlocks(null)).toEqual([]);
  });

  it("slices the heap into rows of 1, 2, 4 ...", () => {
    const rows = buildHeapRows([
      { key: 0, value: 1 },
      { key: 1, value: 2 },
      { key: 2, value: 3 },
      { key: 3, value: 4 },
    ]);
    expect(rows.map((r) => r.length)).toEqual([1, 2, 1]);
    expect(rows[0]?.[0]?.isRoot).toBe(true);
    expect(buildHeapRows([])).toEqual([]);
  });
});

describe("buildCallStackRows", () => {
  const rows = buildCallStackRows(trace.frames, trace.steps[0]);

  it("lists every frame in execution order", () => {
    expect(rows).toHaveLength(trace.frames.length);
    expect(rows[0]?.current).toBe(true);
  });

  it("indents by depth and describes each return", () => {
    expect(rows.some((r) => r.title.startsWith("·  "))).toBe(true);
    expect(rows.every((r) => r.returns.startsWith("→") || r.returns === "running…")).toBe(true);
  });

  it("handles an empty trace", () => {
    expect(buildCallStackRows([], null)).toEqual([]);
  });
});
