export type VertexId = number;
export type Weight = number;

export interface Edge {
  readonly u: VertexId;
  readonly v: VertexId;
  readonly w: Weight;
}

/**
 * The combinatorial instance the algorithm consumes. Deliberately holds no
 * drawing information: everything under `core/algorithm` is layout-blind, which
 * is what lets the same engine run headless (tests, benchmarks, a future
 * worker-based parallel executor).
 */
export interface GraphTopology {
  readonly order: number;
  readonly edges: readonly Edge[];
  readonly source: VertexId;
}

/**
 * Derived out-edge index. `outgoing[u]` lists indices into `topology.edges`.
 * Always rebuilt from a topology; never edited directly.
 */
export interface AdjacencyIndex {
  readonly outgoing: readonly (readonly number[])[];
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export type Positions = readonly Point[];

/** What the editor owns: an instance plus one drawing of it. */
export interface GraphDocument {
  readonly topology: GraphTopology;
  readonly positions: Positions;
}
