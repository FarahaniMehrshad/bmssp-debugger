import { buildAdjacency } from "../graph/adjacency";
import { INFINITE_KEY } from "../graph/pathKey";
import { dijkstra } from "../graph/dijkstra";
import type { AdjacencyIndex, GraphTopology } from "../graph/types";
import { isMajorLine } from "../listings/majorLines";
import { NullTracer, RecordingTracer, TraceLimitExceeded } from "../trace/Tracer";
import type { Trace } from "../trace/types";
import { bmssp } from "./bmssp";
import {
  DEFAULT_BMSSP_PARAMETERS,
  defaultStructureFactory,
  topLevelFor,
  type BmsspParameters,
  type ExecutionContext,
  type StructureFactory,
} from "./ExecutionContext";
import { LabelStore } from "./LabelStore";

export interface RunOptions {
  readonly params?: Partial<BmsspParameters>;
  readonly maxSteps?: number;
  readonly structures?: StructureFactory;
  readonly adjacency?: AdjacencyIndex;
}

export const DEFAULT_MAX_STEPS = 26_000;

const DISTANCE_TOLERANCE = 1e-9;

/**
 * Runs BMSSP with no instrumentation. This is the entry point for benchmarks
 * and for any future parallel executor — it shares every line of algorithm
 * code with the traced run, so the two cannot drift apart.
 */
export function solve(topology: GraphTopology, options: RunOptions = {}): number[] {
  const params = { ...DEFAULT_BMSSP_PARAMETERS, ...options.params };
  const adjacency = options.adjacency ?? buildAdjacency(topology);
  const labels = new LabelStore(topology.order, topology.source, topology.edges.length);
  const ctx: ExecutionContext = {
    topology,
    adjacency,
    params,
    labels,
    tracer: new NullTracer(),
    structures: options.structures ?? defaultStructureFactory,
  };
  bmssp(ctx, topLevelFor(topology.order, params.t), INFINITE_KEY, new Set([topology.source]));
  return labels.distances;
}

/**
 * Runs BMSSP while recording one step per pseudocode line, then checks the
 * result against Dijkstra. A run that blows the step budget still returns a
 * usable prefix, flagged `truncated`.
 */
export function runTrace(topology: GraphTopology, options: RunOptions = {}): Trace {
  const params = { ...DEFAULT_BMSSP_PARAMETERS, ...options.params };
  const adjacency = options.adjacency ?? buildAdjacency(topology);
  const labels = new LabelStore(topology.order, topology.source, topology.edges.length);
  const tracer = new RecordingTracer({
    labels,
    isMajorLine,
    maxSteps: options.maxSteps ?? DEFAULT_MAX_STEPS,
  });
  const ctx: ExecutionContext = {
    topology,
    adjacency,
    params,
    labels,
    tracer,
    structures: options.structures ?? defaultStructureFactory,
  };

  const topLevel = topLevelFor(topology.order, params.t);
  let finished = true;
  try {
    bmssp(ctx, topLevel, INFINITE_KEY, new Set([topology.source]));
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
      topLevel,
      order: topology.order,
      size: topology.edges.length,
    },
    relaxations: labels.relaxations,
  };
}

const finiteOrZero = (x: number | undefined): number => (x === undefined || !Number.isFinite(x) ? 0 : x);
