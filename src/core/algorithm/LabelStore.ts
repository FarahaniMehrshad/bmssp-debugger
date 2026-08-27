import type { VertexId } from "../graph/types";
import type { LabelStateReader } from "../trace/Tracer";

/**
 * Owns d̂, the predecessor forest and the settled set — the state every
 * procedure of the paper shares. Isolating it here keeps the three algorithms
 * free of ambient mutable variables and gives a parallel executor one obvious
 * object to make thread-safe.
 */
export class LabelStore implements LabelStateReader {
  readonly distances: number[];
  readonly predecessors: number[];
  readonly settled = new Set<VertexId>();
  readonly relaxations: number[];

  constructor(order: number, source: VertexId, edgeCount: number) {
    this.distances = new Array<number>(order).fill(Infinity);
    this.predecessors = new Array<number>(order).fill(-1);
    this.relaxations = new Array<number>(edgeCount).fill(0);
    this.distances[source] = 0;
    this.settled.add(source);
  }

  distance(v: VertexId): number {
    return this.distances[v] ?? Infinity;
  }

  /** Unconditional relaxation; the guard lives in the calling pseudocode line. */
  relax(u: VertexId, v: VertexId, value: number, edgeIndex: number): void {
    this.distances[v] = value;
    this.predecessors[v] = u;
    this.relaxations[edgeIndex] = (this.relaxations[edgeIndex] ?? 0) + 1;
  }

  settle(v: VertexId): void {
    this.settled.add(v);
  }

  settleAll(vertices: Iterable<VertexId>): void {
    for (const v of vertices) this.settled.add(v);
  }
}
