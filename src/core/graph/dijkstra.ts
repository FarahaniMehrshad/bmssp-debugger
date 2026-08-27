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
