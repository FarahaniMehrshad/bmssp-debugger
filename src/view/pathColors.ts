import type { ShortestPathTree } from "../core/graph/dijkstra";
import type { AdjacencyIndex, GraphTopology, VertexId } from "../core/graph/types";
import { palette } from "../styles/palette";

/** How the canvas shows the shortest-path tree. */
export type PathColoring = "off" | "full" | "completed";

export interface PathStyle {
  readonly color: string;
  /** False while the head vertex is not complete yet: the edge is drawn as a faint dashed ghost. */
  readonly solid: boolean;
}

/**
 * Colors the tree edges of `tree` by branch: the subtree under each tree child
 * c of the source takes one hue, so every s → v path is a single color. Hues
 * go to the children in vertex-id order and cycle past the end of `hues`.
 * Returns edge index → color; edges outside the tree are absent.
 */
export function branchColors(
  tree: Pick<ShortestPathTree, "predecessors" | "predecessorEdges">,
  source: VertexId,
  hues: readonly string[] = palette.pathColors,
): Map<number, string> {
  const { predecessors, predecessorEdges } = tree;
  const children: VertexId[] = [];
  predecessors.forEach((u, v) => {
    if (u === source && v !== source) children.push(v);
  });
  const hueOf = new Map<VertexId, string>();
  children.forEach((child, rank) => hueOf.set(child, hues[rank % hues.length] ?? palette.edgeTree));

  // The branch root of v: walk up until the parent is the source. A tree has
  // no cycles, so the walk ends; memoised so the whole pass is linear.
  const root = new Map<VertexId, VertexId | null>();
  const rootOf = (v: VertexId): VertexId | null => {
    const path: VertexId[] = [];
    let at = v;
    let found: VertexId | null = null;
    for (;;) {
      const known = root.get(at);
      if (known !== undefined) {
        found = known;
        break;
      }
      const parent = predecessors[at] ?? -1;
      path.push(at);
      if (parent === source) {
        found = at;
        break;
      }
      if (parent < 0 || path.length > predecessors.length) break;
      at = parent;
    }
    for (const step of path) root.set(step, found);
    return found;
  };

  const colors = new Map<number, string>();
  predecessorEdges.forEach((edge, v) => {
    if (edge < 0 || v === source) return;
    const branch = rootOf(v);
    const hue = branch === null ? undefined : hueOf.get(branch);
    if (hue !== undefined) colors.set(edge, hue);
  });
  return colors;
}

/**
 * The tree a finished run built, read off its final labels: for each v, the
 * lowest-index edge pred(v) → v that is tight (d[u] + w = d[v]). That is the
 * edge a strict `<` relaxation over out-edges in index order keeps, as in
 * `heapDijkstra`.
 */
export function treeFromLabels(
  topology: GraphTopology,
  adjacency: AdjacencyIndex,
  predecessors: readonly number[],
  distances: readonly number[],
): Pick<ShortestPathTree, "predecessors" | "predecessorEdges"> {
  const predecessorEdges = predecessors.map((u, v) => {
    if (u < 0) return -1;
    const into = (adjacency.outgoing[u] ?? []).filter((index) => topology.edges[index]?.v === v);
    const tight = into.find((index) => (distances[u] ?? Infinity) + (topology.edges[index]?.w ?? Infinity) === distances[v]);
    return tight ?? into[0] ?? -1;
  });
  return { predecessors, predecessorEdges };
}

/**
 * What each tree edge looks like in `mode`. In "completed" mode the edge into
 * v turns solid once v is complete; until then it is a ghost in its future
 * color, so the full paths stay visible. `complete` null (no run to replay)
 * draws everything solid.
 */
export function pathStyles(
  topology: GraphTopology,
  colors: ReadonlyMap<number, string>,
  mode: PathColoring,
  complete: ReadonlySet<VertexId> | null,
): Map<number, PathStyle> | null {
  if (mode === "off") return null;
  const styles = new Map<number, PathStyle>();
  for (const [index, color] of colors) {
    const head = topology.edges[index]?.v;
    const solid = mode === "full" || complete === null || (head !== undefined && complete.has(head));
    styles.set(index, { color, solid });
  }
  return styles;
}
