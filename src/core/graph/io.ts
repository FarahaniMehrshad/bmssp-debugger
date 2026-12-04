import type { BmsspParameters } from "../algorithm/ExecutionContext";
import { defaultLayout } from "./layout";
import type { GenerationParams } from "./generate";
import type { Edge, GraphDocument, GraphTopology, Point, Positions } from "./types";

export const GRAPH_FORMAT = "bmssp-tracer/graph@1" as const;

export interface GraphFilePayload {
  readonly format: typeof GRAPH_FORMAT;
  readonly topology: GraphTopology;
  readonly positions: Positions;
  readonly generation?: Partial<GenerationParams>;
  readonly algorithm?: Partial<BmsspParameters>;
}

export interface ImportedGraph {
  readonly document: GraphDocument;
  readonly generation?: Partial<GenerationParams>;
  readonly algorithm?: Partial<BmsspParameters>;
}

/** Serializes the studio instance for sharing or reloading. */
export function documentToJson(
  document: GraphDocument,
  extras?: { readonly generation?: GenerationParams; readonly algorithm?: BmsspParameters },
): string {
  const payload: GraphFilePayload = {
    format: GRAPH_FORMAT,
    topology: document.topology,
    positions: document.positions,
    ...(extras?.generation ? { generation: extras.generation } : {}),
    ...(extras?.algorithm ? { algorithm: algorithmForFile(extras.algorithm) } : {}),
  };
  return JSON.stringify(payload, null, 2) + "\n";
}

/** Reads a `bmssp-tracer/graph@1` file and validates it before the editor applies it. */
export function parseGraphJson(text: string): ImportedGraph {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("not a JSON file");
  }
  const doc = raw as GraphFilePayload;
  if (doc.format !== GRAPH_FORMAT) throw new Error("not a BMSSP graph file (unknown format)");
  const topology = readTopology(doc.topology);
  const layoutSeed = readGenerationSeed(doc.generation);
  const positions = readPositions(doc.positions, topology, layoutSeed);
  return {
    document: { topology, positions },
    ...(doc.generation ? { generation: readGenerationPatch(doc.generation) } : {}),
    ...(doc.algorithm ? { algorithm: readAlgorithmPatch(doc.algorithm) } : {}),
  };
}

function readTopology(raw: unknown): GraphTopology {
  if (typeof raw !== "object" || raw === null) throw new Error("missing topology");
  const t = raw as GraphTopology;
  if (typeof t.order !== "number" || !Number.isInteger(t.order) || t.order < 1) {
    throw new Error("topology: order must be a positive integer");
  }
  if (typeof t.source !== "number" || !Number.isInteger(t.source) || t.source < 0 || t.source >= t.order) {
    throw new Error("topology: source must be a vertex id in range");
  }
  if (!Array.isArray(t.edges) || t.edges.length === 0) throw new Error("topology: need at least one edge");
  const edges = t.edges.map((e, i) => readEdge(e, i, t.order));
  return { order: t.order, source: t.source, edges };
}

function readEdge(raw: unknown, index: number, order: number): Edge {
  if (typeof raw !== "object" || raw === null) throw new Error(`edge ${index + 1}: not an object`);
  const e = raw as Edge;
  for (const [key, max] of [
    ["u", order],
    ["v", order],
  ] as const) {
    const id = e[key];
    if (typeof id !== "number" || !Number.isInteger(id) || id < 0 || id >= max) {
      throw new Error(`edge ${index + 1}: ${key} out of range`);
    }
  }
  if (typeof e.w !== "number" || !Number.isFinite(e.w) || e.w < 0) {
    throw new Error(`edge ${index + 1}: weight must be a non-negative finite number`);
  }
  return { u: e.u, v: e.v, w: e.w };
}

function readPositions(raw: unknown, topology: GraphTopology, layoutSeed: number): Positions {
  if (raw === undefined || raw === null) {
    return defaultLayout.compute(topology, { seed: layoutSeed });
  }
  if (!Array.isArray(raw) || raw.length !== topology.order) {
    throw new Error(`positions: need exactly ${topology.order} points`);
  }
  return raw.map((p, i) => readPoint(p, i));
}

function readPoint(raw: unknown, index: number): Point {
  if (typeof raw !== "object" || raw === null) throw new Error(`position ${index + 1}: not an object`);
  const p = raw as Point;
  if (typeof p.x !== "number" || !Number.isFinite(p.x) || typeof p.y !== "number" || !Number.isFinite(p.y)) {
    throw new Error(`position ${index + 1}: x and y must be finite numbers`);
  }
  return { x: p.x, y: p.y };
}

function readGenerationSeed(patch: Partial<GenerationParams> | undefined): number {
  const seed = patch?.seed;
  return typeof seed === "number" && Number.isInteger(seed) && seed > 0 ? seed : 1;
}

function readGenerationPatch(raw: unknown): Partial<GenerationParams> {
  if (typeof raw !== "object" || raw === null) throw new Error("bad generation block");
  const g = raw as Partial<GenerationParams>;
  const out: Partial<GenerationParams> = {};
  if (g.order !== undefined) {
    if (typeof g.order !== "number" || !Number.isInteger(g.order) || g.order < 1) throw new Error("bad generation.order");
    out.order = g.order;
  }
  if (g.size !== undefined) {
    if (typeof g.size !== "number" || !Number.isInteger(g.size) || g.size < 1) throw new Error("bad generation.size");
    out.size = g.size;
  }
  if (g.weightMin !== undefined) {
    if (typeof g.weightMin !== "number" || !Number.isFinite(g.weightMin)) throw new Error("bad generation.weightMin");
    out.weightMin = g.weightMin;
  }
  if (g.weightMax !== undefined) {
    if (typeof g.weightMax !== "number" || !Number.isFinite(g.weightMax)) throw new Error("bad generation.weightMax");
    out.weightMax = g.weightMax;
  }
  if (g.seed !== undefined) {
    if (typeof g.seed !== "number" || !Number.isInteger(g.seed) || g.seed < 1) throw new Error("bad generation.seed");
    out.seed = g.seed;
  }
  if (g.sparsity !== undefined) {
    if (typeof g.sparsity !== "number" || !Number.isFinite(g.sparsity) || g.sparsity < 0 || g.sparsity > 1) {
      throw new Error("bad generation.sparsity");
    }
    out.sparsity = g.sparsity;
  }
  if (g.source !== undefined) {
    if (typeof g.source !== "number" || !Number.isInteger(g.source) || g.source < 0) throw new Error("bad generation.source");
    out.source = g.source;
  }
  return out;
}

/** Automatic L is omitted. A number is the caller's fixed top level. */
function algorithmForFile(algorithm: BmsspParameters): BmsspParameters {
  if (algorithm.l == null) return { k: algorithm.k, t: algorithm.t };
  return algorithm;
}

const MAX_TOP_LEVEL = 16;

function readAlgorithmPatch(raw: unknown): Partial<BmsspParameters> {
  if (typeof raw !== "object" || raw === null) throw new Error("bad algorithm block");
  const a = raw as Partial<BmsspParameters>;
  const out: Partial<BmsspParameters> = {};
  if (a.k !== undefined) {
    if (typeof a.k !== "number" || !Number.isInteger(a.k) || a.k < 1) throw new Error("bad algorithm.k");
    out.k = a.k;
  }
  if (a.t !== undefined) {
    if (typeof a.t !== "number" || !Number.isInteger(a.t) || a.t < 1) throw new Error("bad algorithm.t");
    out.t = a.t;
  }
  out.l = readTopLevel(a.l);
  return out;
}

function readTopLevel(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_TOP_LEVEL) {
    throw new Error("bad algorithm.l");
  }
  return value;
}