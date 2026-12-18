import type { AdjacencyIndex, GraphTopology } from "./types";

/**
 * Textbook Dijkstra, used only as a correctness oracle for the BMSSP run.
 * Kept independent of `core/structures` on purpose: an oracle that shared the
 * heap under test would not be an oracle.
 */
export function dijkstra(topology: GraphTopology, adjacency: AdjacencyIndex): number[] {
  const n = topology.order;
  const dist = new Array<number>(n).fill(Infinity);
  const settled = new Array<boolean>(n).fill(false);
  dist[topology.source] = 0;

  for (let iteration = 0; iteration < n; iteration++) {
    let u = -1;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!settled[i] && dist[i] < best) {
        best = dist[i];
        u = i;
      }
    }
    if (u < 0) break;
    settled[u] = true;
    for (const edgeIndex of adjacency.outgoing[u] ?? []) {
      const edge = topology.edges[edgeIndex];
      if (!edge) continue;
      const candidate = dist[u] + edge.w;
      if (candidate < dist[edge.v]) dist[edge.v] = candidate;
    }
  }
  return dist;
}

export interface ShortestPathTree {
  readonly distances: readonly number[];
  /** Edges on the chosen path to each vertex; the second component of a `PathKey`. */
  readonly hops: readonly number[];
  /** Tail of the tree edge into each vertex, or -1 for the source and unreachable vertices. */
  readonly predecessors: readonly number[];
  /** Index into `topology.edges` of the tree edge into each vertex, or -1. */
  readonly predecessorEdges: readonly number[];
}

/**
 * The shortest-path tree BMSSP ends with: every vertex keeps its
 * lexicographically least path under Assumption 2.1, ranked by length, then
 * hop count, then predecessor id (`LabelStore.improves`). Among parallel
 * edges from the same predecessor, the lowest index wins.
 *
 * Like `dijkstra` above, this is O(n²) and shares nothing with the code under
 * test, so it can serve as the canvas's reference tree on every screen.
 */
export function shortestPathTree(topology: GraphTopology, adjacency: AdjacencyIndex): ShortestPathTree {
  const n = topology.order;
  const distances = new Array<number>(n).fill(Infinity);
  const hops = new Array<number>(n).fill(Infinity);
  const predecessors = new Array<number>(n).fill(-1);
  const predecessorEdges = new Array<number>(n).fill(-1);
  const settled = new Array<boolean>(n).fill(false);
  distances[topology.source] = 0;
  hops[topology.source] = 0;

  for (let iteration = 0; iteration < n; iteration++) {
    let u = -1;
    for (let i = 0; i < n; i++) {
      if (settled[i] || distances[i] === Infinity) continue;
      if (u < 0 || ranksBefore(distances[i], hops[i], i, distances[u], hops[u], u)) u = i;
    }
    if (u < 0) break;
    settled[u] = true;
    for (const edgeIndex of adjacency.outgoing[u] ?? []) {
      const edge = topology.edges[edgeIndex];
      if (!edge || edge.v === topology.source || settled[edge.v]) continue;
      const length = distances[u] + edge.w;
      const hopCount = hops[u] + 1;
      const better =
        length !== distances[edge.v]
          ? length < distances[edge.v]
          : hopCount !== hops[edge.v]
            ? hopCount < hops[edge.v]
            : u !== predecessors[edge.v]
              ? u < predecessors[edge.v]
              : edgeIndex < predecessorEdges[edge.v];
      if (!better) continue;
      distances[edge.v] = length;
      hops[edge.v] = hopCount;
      predecessors[edge.v] = u;
      predecessorEdges[edge.v] = edgeIndex;
    }
  }
  return { distances, hops, predecessors, predecessorEdges };
}

/** `⟨da, ha, a⟩ < ⟨db, hb, b⟩`, as in `compareKeys`. */
function ranksBefore(da: number, ha: number, a: number, db: number, hb: number, b: number): boolean {
  if (da !== db) return da < db;
  if (ha !== hb) return ha < hb;
  return a < b;
}
