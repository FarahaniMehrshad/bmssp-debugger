import type { AdjacencyIndex, GraphTopology } from "./types";

/** Builds the out-edge index for a topology. Pure; safe to memoise on identity. */
export function buildAdjacency(topology: GraphTopology): AdjacencyIndex {
  const outgoing: number[][] = Array.from({ length: topology.order }, () => []);
  topology.edges.forEach((edge, index) => {
    const list = outgoing[edge.u];
    if (list) list.push(index);
  });
  return { outgoing };
}
