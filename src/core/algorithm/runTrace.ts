import { buildAdjacency } from "../graph/adjacency";
import { INFINITE_KEY } from "../graph/pathKey";
import { dijkstra } from "../graph/dijkstra";
import type { AdjacencyIndex, GraphTopology } from "../graph/types";
import { isMajorLine } from "../listings/majorLines";
import { createOpCounts, snapshotOpCounts, type OpCounts } from "../metrics/OpCounts";
import { NullTracer, RecordingTracer, TraceLimitExceeded, type Tracer } from "../trace/Tracer";
import type { Trace } from "../trace/types";
import { bmssp } from "./bmssp";
import {
  createStructureFactory,
  DEFAULT_BMSSP_PARAMETERS,
  resolveTopLevel,
  type BmsspParameters,
  type ExecutionContext,
  type StructureFactory,
} from "./ExecutionContext";
import { heapDijkstra } from "./heapDijkstra";
import { LabelStore } from "./LabelStore";

export interface RunOptions {
  readonly params?: Partial<BmsspParameters>;
  readonly maxSteps?: number;
  readonly structures?: StructureFactory;
  readonly adjacency?: AdjacencyIndex;
  /**
   * Counter sink. `solve` charges work here so callers can read it back;
   * a supplied `structures` factory is only counted if it was built on it.
   */
  readonly ops?: OpCounts;
}

export const DEFAULT_MAX_STEPS = 26_000;

const DISTANCE_TOLERANCE = 1e-9;

/** A top-level procedure the runners can drive, headless or traced. */
interface Procedure {
  /** Recursion depth reported in `TraceParams.topLevel` (0 for flat procedures). */
  topLevel(topology: GraphTopology, params: BmsspParameters): number;
  run(ctx: ExecutionContext): void;
}

const BMSSP_PROCEDURE: Procedure = {
  topLevel: (topology, params) => resolveTopLevel(topology.order, params),
  run: (ctx) => {
    const { topology, params } = ctx;
    bmssp(ctx, resolveTopLevel(topology.order, params), INFINITE_KEY, new Set([topology.source]));
  },
};

const DIJKSTRA_PROCEDURE: Procedure = {
  topLevel: () => 0,
  run: (ctx) => {
    heapDijkstra(ctx);
  },
};

function createContext(topology: GraphTopology, options: RunOptions, tracer: Tracer): ExecutionContext {
  const ops = options.ops ?? createOpCounts();
  return {
    topology,
    adjacency: options.adjacency ?? buildAdjacency(topology),
    params: { ...DEFAULT_BMSSP_PARAMETERS, ...options.params },
    labels: new LabelStore(topology.order, topology.source, topology.edges.length, ops),
    tracer,
    structures: options.structures ?? createStructureFactory(ops),
    ops,
  };
}

function solveWith(procedure: Procedure, topology: GraphTopology, options: RunOptions): number[] {
  const ctx = createContext(topology, options, new NullTracer());
  procedure.run(ctx);
  return ctx.labels.distances;
}

function traceWith(procedure: Procedure, topology: GraphTopology, options: RunOptions): Trace {
  // The tracer needs the labels and counters, and the context needs the
  // tracer, so build the context first and swap the recorder in.
  const draft = createContext(topology, options, new NullTracer());
  const tracer = new RecordingTracer({
    labels: draft.labels,
    ops: draft.ops,
    isMajorLine,
    maxSteps: options.maxSteps ?? DEFAULT_MAX_STEPS,
  });
  const ctx: ExecutionContext = { ...draft, tracer };
  const { labels, params, adjacency, ops } = ctx;

  let finished = true;
  try {
    procedure.run(ctx);
  } catch (error) {
    if (!(error instanceof TraceLimitExceeded)) throw error;
    finished = false;
    tracer.unwind();
  }

  const reference = dijkstra(topology, adjacency);
  const matches = labels.distances.every(
    (value, v) => Math.abs(finiteOrZero(value) - finiteOrZero(reference[v])) <= DISTANCE_TOLERANCE,
  );

  return {
    steps: tracer.steps,
    frames: tracer.frames,
    distances: labels.distances,
    reference,
    correct: finished && matches,
    truncated: !finished,
    params: {
      ...params,
      topLevel: procedure.topLevel(topology, params),
      order: topology.order,
      size: topology.edges.length,
    },
    relaxations: labels.relaxations,
    ops: snapshotOpCounts(ops),
  };
}

/**
 * Runs BMSSP with no instrumentation. This is the entry point for benchmarks
 * and for any future parallel executor — it shares every line of algorithm
 * code with the traced run, so the two cannot drift apart.
 */
export function solve(topology: GraphTopology, options: RunOptions = {}): number[] {
  return solveWith(BMSSP_PROCEDURE, topology, options);
}

/**
 * Runs BMSSP while recording one step per pseudocode line, then checks the
 * result against Dijkstra. A run that blows the step budget still returns a
 * usable prefix, flagged `truncated`.
 */
export function runTrace(topology: GraphTopology, options: RunOptions = {}): Trace {
  return traceWith(BMSSP_PROCEDURE, topology, options);
}

/** Binary-heap Dijkstra with no instrumentation — the benchmark baseline. */
export function solveDijkstra(topology: GraphTopology, options: RunOptions = {}): number[] {
  return solveWith(DIJKSTRA_PROCEDURE, topology, options);
}

/**
 * Binary-heap Dijkstra recorded in the same `Trace` format as BMSSP, checked
 * against the independent O(n²) oracle. `params` is ignored by the algorithm.
 */
export function runDijkstraTrace(topology: GraphTopology, options: RunOptions = {}): Trace {
  return traceWith(DIJKSTRA_PROCEDURE, topology, options);
}

const finiteOrZero = (x: number | undefined): number => (x === undefined || !Number.isFinite(x) ? 0 : x);
