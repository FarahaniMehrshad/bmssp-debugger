import { describe, expect, it } from "vitest";
import { runDijkstraTrace } from "../core/algorithm/runTrace";
import { buildAdjacency } from "../core/graph/adjacency";
import { shortestPathTree } from "../core/graph/dijkstra";
import { DISCONNECTED_GRAPH, TRACE_NOTE_GRAPH } from "../core/testing/fixtures";
import type { GraphTopology } from "../core/graph/types";
import { palette } from "../styles/palette";
import { branchColors, pathStyles, treeFromLabels } from "./pathColors";

const treeOf = (topology: GraphTopology) => shortestPathTree(topology, buildAdjacency(topology));

describe("branchColors", () => {
  // s→a, s→b are the branches; a's subtree is c, d, g, f (via c), b's is e.
  const colors = branchColors(treeOf(TRACE_NOTE_GRAPH), TRACE_NOTE_GRAPH.source);
  const [first, second] = palette.pathColors;

  it("gives every edge on an s → v path the color of its branch", () => {
    for (const edge of [0, 2, 3, 4, 5]) expect(colors.get(edge)).toBe(first);
    for (const edge of [1, 6]) expect(colors.get(edge)).toBe(second);
  });

  it("leaves edges outside the tree uncolored", () => {
    expect(colors.has(7)).toBe(false);
    expect(colors.has(8)).toBe(false);
    expect(colors.size).toBe(7);
  });

  it("gives each branch its own hue while there are enough", () => {
    const star: GraphTopology = {
      order: 9,
      source: 0,
      edges: Array.from({ length: 8 }, (_, i) => ({ u: 0, v: 8 - i, w: 1 })),
    };
    const starColors = branchColors(treeOf(star), 0);
    expect(new Set(starColors.values()).size).toBe(8);
    // Hues follow the child's vertex id, not edge order.
    expect(starColors.get(7)).toBe(first);
  });

  it("cycles the hues past the end of the list", () => {
    const hues = ["#111111", "#222222"];
    const star: GraphTopology = { order: 4, source: 0, edges: [1, 2, 3].map((v) => ({ u: 0, v, w: 1 })) };
    expect([...branchColors(treeOf(star), 0, hues).values()]).toEqual(["#111111", "#222222", "#111111"]);
  });

  it("colors nothing a source cannot reach", () => {
    const disconnected = branchColors(treeOf(DISCONNECTED_GRAPH), 0);
    expect([...disconnected.keys()].sort()).toEqual([0, 1]);
  });
});

describe("treeFromLabels", () => {
  // s→x 1, x→v 1, s→y 0, y→z 0, z→v 2: both paths to v have length 2. BMSSP
  // takes the 2-hop one through x; heap Dijkstra settles y and z first and
  // keeps the path through z.
  const tie: GraphTopology = {
    order: 5,
    source: 0,
    edges: [
      { u: 0, v: 1, w: 1 },
      { u: 1, v: 2, w: 1 },
      { u: 0, v: 3, w: 0 },
      { u: 3, v: 4, w: 0 },
      { u: 4, v: 2, w: 2 },
    ],
  };

  it("reads the tree heap Dijkstra built, not the BMSSP one", () => {
    const trace = runDijkstraTrace(tie);
    const final = trace.steps.at(-1)!;
    const tree = treeFromLabels(tie, buildAdjacency(tie), final.predecessors, final.distances);
    expect(tree.predecessorEdges[2]).toBe(4);
    expect(treeOf(tie).predecessorEdges[2]).toBe(1);
    expect(branchColors(tree, 0).get(4)).toBe(branchColors(tree, 0).get(2));
  });

  it("picks the tight edge among parallel ones", () => {
    const parallel: GraphTopology = { order: 2, source: 0, edges: [{ u: 0, v: 1, w: 5 }, { u: 0, v: 1, w: 2 }] };
    const tree = treeFromLabels(parallel, buildAdjacency(parallel), [-1, 0], [0, 2]);
    expect(tree.predecessorEdges).toEqual([-1, 1]);
  });
});

describe("pathStyles", () => {
  const colors = branchColors(treeOf(TRACE_NOTE_GRAPH), TRACE_NOTE_GRAPH.source);

  it("is null when the coloring is off", () => {
    expect(pathStyles(TRACE_NOTE_GRAPH, colors, "off", new Set())).toBeNull();
  });

  it("draws the whole tree solid in full mode", () => {
    const styles = pathStyles(TRACE_NOTE_GRAPH, colors, "full", new Set([0]));
    expect([...styles!.values()].every((style) => style.solid)).toBe(true);
  });

  it("makes an edge solid exactly when its head vertex is complete", () => {
    // s, a, c complete: edges s→a (0) and a→c (2) are solid, the rest ghosts.
    const styles = pathStyles(TRACE_NOTE_GRAPH, colors, "completed", new Set([0, 1, 3]))!;
    const solid = [...styles].filter(([, style]) => style.solid).map(([edge]) => edge);
    expect(solid.sort()).toEqual([0, 2]);
    expect(styles.size).toBe(colors.size);
  });

  it("draws everything solid with no run to replay", () => {
    const styles = pathStyles(TRACE_NOTE_GRAPH, colors, "completed", null)!;
    expect([...styles.values()].every((style) => style.solid)).toBe(true);
  });
});
