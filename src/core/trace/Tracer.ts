import type { VertexId } from "../graph/types";
import { snapshotOpCounts, type OpCounts } from "../metrics/OpCounts";
import type { BlockSnapshot } from "../structures/BoundedBatchQueue";
import type { HeapSnapshot } from "../structures/PriorityQueue";
import type { Snapshotable } from "../structures/Snapshotable";
import type {
  AlgorithmName,
  Frame,
  FrameArgs,
  FrameReturn,
  FrameStatus,
  FrozenLocals,
  LiveStepFocus,
  Locals,
  MarkedSets,
  StepFocus,
  TraceStep,
} from "./types";

/** Read-only window onto the distance labels, for snapshotting. */
export interface LabelStateReader {
  readonly distances: readonly number[];
  readonly predecessors: readonly number[];
  readonly settled: ReadonlySet<VertexId>;
}

/**
 * The observation seam. Algorithms call into a `Tracer` and never know whether
 * anything is listening — `NullTracer` makes instrumentation cost nothing,
 * which is what allows the same code to serve both the debugger and a
 * throughput benchmark.
 */
export interface Tracer {
  open(algorithm: AlgorithmName, args: FrameArgs, locals: Locals): Frame;
  close(frame: Frame, ret: FrameReturn, status?: FrameStatus): void;
  /** `focus` may hold live collections; only a recording tracer copies them. */
  emit(line: number, focus?: LiveStepFocus, note?: string): void;
  attachQueue(frame: Frame, queue: Snapshotable<BlockSnapshot>): void;
  attachHeap(frame: Frame, heap: Snapshotable<HeapSnapshot>): void;
}

/** Raised when a run exceeds the step budget; the partial trace is still usable. */
export class TraceLimitExceeded extends Error {
  constructor(limit: number) {
    super(`Trace exceeded ${limit} steps`);
    this.name = "TraceLimitExceeded";
  }
}

let nullFrameId = 0;

/** Discards everything. Used for headless runs and benchmarks. */
export class NullTracer implements Tracer {
  open(algorithm: AlgorithmName, args: FrameArgs, locals: Locals): Frame {
    return {
      id: nullFrameId++,
      algorithm,
      args,
      parent: null,
      depth: 0,
      children: [],
      locals,
      ret: null,
      status: "running",
      start: 0,
      end: -1,
    };
  }
  close(): void {}
  emit(): void {}
  attachQueue(): void {}
  attachHeap(): void {}
}

export interface RecordingTracerOptions {
  readonly labels: LabelStateReader;
  readonly ops: Readonly<OpCounts>;
  readonly isMajorLine: (algorithm: AlgorithmName, line: number) => boolean;
  readonly maxSteps: number;
}

interface FrameStructures {
  queue?: Snapshotable<BlockSnapshot>;
  heap?: Snapshotable<HeapSnapshot>;
}

/** Records one step per pseudocode line, each carrying a full state snapshot. */
export class RecordingTracer implements Tracer {
  private readonly stepList: TraceStep[] = [];
  private readonly frameList: Frame[] = [];
  private readonly stack: number[] = [];
  private readonly structures = new Map<number, FrameStructures>();

  constructor(private readonly options: RecordingTracerOptions) {}

  get steps(): readonly TraceStep[] {
    return this.stepList;
  }

  get frames(): readonly Frame[] {
    return this.frameList;
  }

  open(algorithm: AlgorithmName, args: FrameArgs, locals: Locals): Frame {
    const parent = this.stack.length > 0 ? (this.stack[this.stack.length - 1] as number) : null;
    const frame: Frame = {
      id: this.frameList.length,
      algorithm,
      args,
      parent,
      depth: this.stack.length,
      children: [],
      locals,
      ret: null,
      status: "running",
      start: this.stepList.length,
      end: -1,
    };
    this.frameList.push(frame);
    if (parent !== null) (this.frameList[parent] as Frame).children.push(frame.id);
    this.stack.push(frame.id);
    return frame;
  }

  close(frame: Frame, ret: FrameReturn, status: FrameStatus = "done"): void {
    frame.ret = ret;
    frame.status = status;
    frame.end = this.stepList.length - 1;
    this.stack.pop();
  }

  attachQueue(frame: Frame, queue: Snapshotable<BlockSnapshot>): void {
    this.structuresFor(frame.id).queue = queue;
  }

  attachHeap(frame: Frame, heap: Snapshotable<HeapSnapshot>): void {
    this.structuresFor(frame.id).heap = heap;
  }

  emit(line: number, focus: LiveStepFocus = {}, note = ""): void {
    if (this.stepList.length >= this.options.maxSteps) {
      throw new TraceLimitExceeded(this.options.maxSteps);
    }
    const frameId = this.stack[this.stack.length - 1];
    if (frameId === undefined) return;
    const frame = this.frameList[frameId] as Frame;
    const queueOwner = this.nearest((s) => s.queue !== undefined);
    const heapOwner = this.nearest((s) => s.heap !== undefined);
    const { labels } = this.options;

    this.stepList.push({
      index: this.stepList.length,
      line,
      algorithm: frame.algorithm,
      frameId: frame.id,
      stack: this.stack.slice(),
      locals: freezeLocals(frame.locals),
      distances: labels.distances.slice(),
      predecessors: labels.predecessors.slice(),
      settled: [...labels.settled],
      queue: queueOwner === null ? null : (this.structures.get(queueOwner)?.queue?.snapshot() ?? null),
      queueFrameId: queueOwner,
      heap: heapOwner === null ? null : (this.structures.get(heapOwner)?.heap?.snapshot() ?? null),
      heapFrameId: heapOwner,
      focus: freezeFocus(focus),
      note,
      ops: snapshotOpCounts(this.options.ops),
      major: this.options.isMajorLine(frame.algorithm, line),
    });
  }

  /** Marks every still-open frame as truncated. Called after the step budget blows. */
  unwind(): void {
    while (this.stack.length > 0) {
      const id = this.stack.pop() as number;
      const frame = this.frameList[id] as Frame;
      frame.status = "truncated";
      frame.end = this.stepList.length - 1;
    }
  }

  private structuresFor(id: number): FrameStructures {
    let entry = this.structures.get(id);
    if (!entry) {
      entry = {};
      this.structures.set(id, entry);
    }
    return entry;
  }

  /** Nearest enclosing frame owning the requested structure. */
  private nearest(predicate: (s: FrameStructures) => boolean): number | null {
    for (let i = this.stack.length - 1; i >= 0; i--) {
      const id = this.stack[i] as number;
      const entry = this.structures.get(id);
      if (entry && predicate(entry)) return id;
    }
    return null;
  }
}

function freezeFocus(focus: LiveStepFocus): StepFocus {
  const { pulled, sets, ...rest } = focus;
  const frozen: { -readonly [K in keyof StepFocus]: StepFocus[K] } = { ...rest };
  if (pulled !== undefined) frozen.pulled = [...pulled];
  if (sets !== undefined) {
    const frozenSets: { -readonly [K in keyof MarkedSets]: MarkedSets[K] } = {};
    for (const [name, members] of Object.entries(sets) as [keyof MarkedSets, Iterable<VertexId>][]) {
      frozenSets[name] = [...members];
    }
    frozen.sets = frozenSets;
  }
  return frozen;
}

function freezeLocals(locals: Locals): FrozenLocals {
  const frozen: FrozenLocals = {};
  for (const [name, value] of Object.entries(locals)) {
    if (typeof value === "function") frozen[name] = value();
    else if (value instanceof Set) frozen[name] = [...value];
    else if (Array.isArray(value)) frozen[name] = value.slice();
    else frozen[name] = value as FrozenLocals[string];
  }
  return frozen;
}
