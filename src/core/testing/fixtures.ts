import type { GraphTopology } from "../graph/types";

/**
 * The 8-vertex instance used throughout the hand-verified trace notes
 * (s a b c d e f g -> 0..7).
 *
 * s→a 2 · s→b 5 · a→c 3 · a→d 4 · c→f 6 · d→g 3 · b→e 7 · e→g 2 · g→f 2
 */
export const TRACE_NOTE_GRAPH: GraphTopology = {
  order: 8,
  source: 0,
  edges: [
    { u: 0, v: 1, w: 2 },
    { u: 0, v: 2, w: 5 },
    { u: 1, v: 3, w: 3 },
    { u: 1, v: 4, w: 4 },
    { u: 3, v: 6, w: 6 },
    { u: 4, v: 7, w: 3 },
    { u: 2, v: 5, w: 7 },
    { u: 5, v: 7, w: 2 },
    { u: 7, v: 6, w: 2 },
  ],
};

/** Distances from s, in vertex-index order. */
export const TRACE_NOTE_DISTANCES: readonly number[] = [0, 2, 5, 5, 6, 12, 11, 9];

/** A vertex with no in-edges beyond the source, plus one unreachable vertex. */
export const DISCONNECTED_GRAPH: GraphTopology = {
  order: 4,
  source: 0,
  edges: [
    { u: 0, v: 1, w: 3 },
    { u: 1, v: 2, w: 4 },
  ],
};
