import type { PathKey } from "../graph/pathKey";
import type { VertexId } from "../graph/types";
import type { OpCounts } from "../metrics/OpCounts";
import type { BlockSnapshot } from "../structures/BoundedBatchQueue";
import type { HeapSnapshot } from "../structures/PriorityQueue";

export type AlgorithmName = "BMSSP" | "FindPivots" | "BaseCase" | "Dijkstra";

/** Frozen value stored on a step. */
export type FrozenLocalValue = number | string | boolean | null | readonly (number | string)[];

/**
 * Live value held on a frame while it runs. Sets stay live so later steps see
 * later contents; a thunk defers costly formatting until a step is recorded,
 * so untraced runs never pay for it.
 */
export type LocalValue =
  | number
  | string
  | boolean
  | null
  | readonly (number | string)[]
  | ReadonlySet<number>
  | (() => FrozenLocalValue);

export type Locals = Record<string, LocalValue>;
export type FrozenLocals = Record<string, FrozenLocalValue>;

/** Vertex sets the canvas paints for a given step. */
export interface MarkedSets {
  readonly S?: readonly VertexId[];
  readonly Si?: readonly VertexId[];
  readonly W?: readonly VertexId[];
  readonly Wi?: readonly VertexId[];
  readonly P?: readonly VertexId[];
  readonly U?: readonly VertexId[];
  readonly U0?: readonly VertexId[];
  readonly Ui?: readonly VertexId[];
}

export interface StepFocus {
  readonly edge?: number;
  readonly relaxed?: VertexId;
  readonly node?: VertexId;
  /** True while the step is only testing a condition, not committing to it. */
  readonly probe?: boolean;
  readonly forest?: readonly number[];
  readonly pulled?: readonly VertexId[];
  readonly sets?: MarkedSets;
}

/** `MarkedSets` as an algorithm passes them: live collections, not copies. */
export type LiveMarkedSets = { readonly [K in keyof MarkedSets]?: Iterable<VertexId> };

/**
 * What an algorithm hands to `Tracer.emit`. Collections are passed live and
 * only copied by a recording tracer, so a headless run allocates nothing
 * proportional to their size.
 */
export interface LiveStepFocus extends Omit<StepFocus, "pulled" | "sets"> {
  readonly pulled?: Iterable<VertexId>;
  readonly sets?: LiveMarkedSets;
}

export type FrameStatus = "running" | "done" | "success" | "partial" | "early" | "truncated";

export interface FrameArgs {
  readonly level?: number;
  readonly bound: PathKey;
  readonly sources: readonly VertexId[];
}

export type FrameReturn =
  | {
      readonly kind: "pivots";
      readonly pivots: readonly VertexId[];
      readonly witnesses: readonly VertexId[];
      readonly early: boolean;
    }
  | {
      readonly kind: "bounded";
      readonly boundPrime: PathKey;
      readonly complete: readonly VertexId[];
      readonly partial: boolean;
    };

export interface Frame {
  readonly id: number;
  readonly algorithm: AlgorithmName;
  readonly args: FrameArgs;
  readonly parent: number | null;
  readonly depth: number;
  readonly children: number[];
  /** Mutated by the running procedure; snapshotted into each step. */
  locals: Locals;
  ret: FrameReturn | null;
  status: FrameStatus;
  readonly start: number;
  end: number;
}

export interface TraceStep {
  readonly index: number;
  readonly line: number;
  readonly algorithm: AlgorithmName;
  readonly frameId: number;
  readonly stack: readonly number[];
  readonly locals: FrozenLocals;
  readonly distances: readonly number[];
  readonly predecessors: readonly number[];
  readonly settled: readonly VertexId[];
  readonly queue: BlockSnapshot | null;
  readonly queueFrameId: number | null;
  readonly heap: HeapSnapshot | null;
  readonly heapFrameId: number | null;
  readonly focus: StepFocus;
  readonly note: string;
  /** Cumulative operation counts at the moment this step was emitted. */
  readonly ops: Readonly<OpCounts>;
  /** True for lines that count as one operation in coarse stepping mode. */
  readonly major: boolean;
}

export interface TraceParams {
  readonly k: number;
  readonly t: number;
  readonly topLevel: number;
  readonly order: number;
  readonly size: number;
}

export interface Trace {
  readonly steps: readonly TraceStep[];
  readonly frames: readonly Frame[];
  readonly distances: readonly number[];
  readonly reference: readonly number[];
  readonly correct: boolean;
  readonly truncated: boolean;
  readonly params: TraceParams;
  readonly relaxations: readonly number[];
  /** Operation counts for the whole (possibly truncated) run. */
  readonly ops: Readonly<OpCounts>;
}
