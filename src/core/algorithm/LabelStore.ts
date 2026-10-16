import { pathKey, type PathKey } from "../graph/pathKey";
import type { VertexId } from "../graph/types";
import { createOpCounts, type OpCounts } from "../metrics/OpCounts";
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
  /** Edge count of the path behind each d̂ — the second component of a `PathKey`. */
  readonly hops: number[];
  readonly settled = new Set<VertexId>();
  readonly relaxations: number[];

  constructor(
    order: number,
    source: VertexId,
    edgeCount: number,
    private readonly ops: OpCounts = createOpCounts(),
  ) {
    this.distances = new Array<number>(order).fill(Infinity);
    this.predecessors = new Array<number>(order).fill(-1);
    this.hops = new Array<number>(order).fill(Infinity);
    this.relaxations = new Array<number>(edgeCount).fill(0);
    this.distances[source] = 0;
    this.hops[source] = 0;
    this.settled.add(source);
  }

  distance(v: VertexId): number {
    return this.distances[v] ?? Infinity;
  }

  /** v's current rank among all vertices: ⟨d̂[v], hops[v], v⟩. */
  keyOf(v: VertexId): PathKey {
    return pathKey(this.distance(v), this.hops[v] ?? Infinity, v);
  }

  /** The rank v would get from the path through u: ⟨d̂[u] + w, hops[u] + 1, v⟩. */
  candidateKey(u: VertexId, v: VertexId, w: number): PathKey {
    return pathKey(this.distance(u) + w, (this.hops[u] ?? Infinity) + 1, v);
  }

  /**
   * Assumption 2.1's `d̂[u] + w_uv ≤ d̂[v]`: compares the path through u with
   * v's current path as ⟨length, hops, predecessor⟩. Both end at v, so the
   * predecessor is the first place two distinct paths can differ. Equality
   * means it is the very same path, which `≤` (Remark 3.4) deliberately
   * accepts.
   */
  improves(u: VertexId, v: VertexId, w: number): boolean {
    const length = this.distance(u) + w;
    const current = this.distance(v);
    if (length !== current) return length < current;
    if (length === Infinity) return false;
    const hops = (this.hops[u] ?? Infinity) + 1;
    const currentHops = this.hops[v] ?? Infinity;
    if (hops !== currentHops) return hops < currentHops;
    return u <= (this.predecessors[v] ?? -1);
  }

  /** Unconditional relaxation; the guard lives in the calling pseudocode line. */
  relax(u: VertexId, v: VertexId, value: number, edgeIndex: number): void {
    this.ops.improve++;
    this.distances[v] = value;
    this.hops[v] = (this.hops[u] ?? Infinity) + 1;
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
