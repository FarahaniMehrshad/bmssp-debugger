import type { PathKey } from "../graph/pathKey";
import type { AdjacencyIndex, Edge, GraphTopology, VertexId } from "../graph/types";
import type { OpCounts } from "../metrics/OpCounts";
import { BinaryHeap } from "../structures/BinaryHeap";
import { BlockQueue } from "../structures/BlockQueue";
import type { BlockSnapshot, BoundedBatchQueue } from "../structures/BoundedBatchQueue";
import type { HeapSnapshot, PriorityQueue } from "../structures/PriorityQueue";
import type { Snapshotable } from "../structures/Snapshotable";
import type { Tracer } from "../trace/Tracer";
import type { LabelStore } from "./LabelStore";

export interface BmsspParameters {
  /** Branching / pivot threshold. */
  readonly k: number;
  /** Level exponent; a level-l call may pull M = 2^((l-1)t) at a time. */
  readonly t: number;
  /**
   * Top-level recursion depth for the first BMSSP call.
   * `null` or omitted means ⌈log₂ n / t⌉.
   */
  readonly l?: number | null;
}

export const DEFAULT_BMSSP_PARAMETERS: BmsspParameters = { k: 3, t: 2 };

export type TracedQueue = BoundedBatchQueue<VertexId> & Snapshotable<BlockSnapshot>;
export type TracedHeap = PriorityQueue<VertexId> & Snapshotable<HeapSnapshot>;

/**
 * Abstract factory for the two containers the paper needs. Injecting it is
 * what makes Algorithm 3 open for extension: point this at a lock-free queue
 * and BMSSP itself needs no edit.
 */
export interface StructureFactory {
  createQueue(capacity: number, upperBound: PathKey): TracedQueue;
  createHeap(): TracedHeap;
}

/** The stock structures, charging their work to `ops`. */
export function createStructureFactory(ops: OpCounts): StructureFactory {
  return {
    createQueue: (capacity, upperBound) => new BlockQueue(capacity, upperBound, ops),
    createHeap: () => new BinaryHeap(ops),
  };
}

/** Everything a procedure needs, passed explicitly rather than closed over. */
export interface ExecutionContext {
  readonly topology: GraphTopology;
  readonly adjacency: AdjacencyIndex;
  readonly params: BmsspParameters;
  readonly labels: LabelStore;
  readonly tracer: Tracer;
  readonly structures: StructureFactory;
  /** Operation counters; structures from `createStructureFactory` share the same record. */
  readonly ops: OpCounts;
}

export function outgoingEdges(ctx: ExecutionContext, u: VertexId): readonly number[] {
  return ctx.adjacency.outgoing[u] ?? [];
}

export function edgeAt(ctx: ExecutionContext, index: number): Edge | undefined {
  return ctx.topology.edges[index];
}

/** Top recursion level: ⌈log₂ n / t⌉, at least 1. */
export function topLevelFor(order: number, t: number): number {
  return Math.max(1, Math.ceil(Math.log2(Math.max(2, order)) / t));
}

/** The level the top BMSSP call actually starts at. */
export function resolveTopLevel(order: number, params: Pick<BmsspParameters, "t" | "l">): number {
  return params.l == null ? topLevelFor(order, params.t) : params.l;
}
