import {
  DEFAULT_BMSSP_PARAMETERS,
  type BmsspParameters,
} from "../core/algorithm/ExecutionContext";
import {
  addEdge,
  addVertex,
  moveVertex,
  removeEdgeAt,
  removeVertex,
  setEdgeWeight,
  setSource,
} from "../core/graph/edits";
import {
  DEFAULT_GENERATION_PARAMS,
  generateTopology,
  type GenerationParams,
} from "../core/graph/generate";
import { defaultLayout, makeReadable } from "../core/graph/layout";
import type { GraphDocument, Point, VertexId } from "../core/graph/types";

/** Everything that determines what gets run: the instance and the parameters. */
export interface WorkspaceState {
  readonly generation: GenerationParams;
  readonly algorithm: BmsspParameters;
  readonly document: GraphDocument;
}

export type WorkspaceAction =
  | { readonly type: "generation/patch"; readonly patch: Partial<GenerationParams> }
  | { readonly type: "algorithm/patch"; readonly patch: Partial<BmsspParameters> }
  | { readonly type: "graph/regenerate" }
  | { readonly type: "graph/relayout"; readonly seed: number }
  | { readonly type: "vertex/add"; readonly at: Point }
  | { readonly type: "vertex/remove"; readonly id: VertexId }
  | { readonly type: "vertex/move"; readonly id: VertexId; readonly to: Point }
  | { readonly type: "vertex/setSource"; readonly id: VertexId }
  | { readonly type: "edge/add"; readonly u: VertexId; readonly v: VertexId; readonly weight: number }
  | { readonly type: "edge/remove"; readonly index: number }
  | { readonly type: "edge/setWeight"; readonly index: number; readonly weight: number }
  | {
      readonly type: "graph/import";
      readonly document: GraphDocument;
      readonly generation?: Partial<GenerationParams>;
      readonly algorithm?: Partial<BmsspParameters>;
    };

function buildDocument(generation: GenerationParams): GraphDocument {
  const topology = generateTopology(generation);
  return { topology, positions: defaultLayout.compute(topology, { seed: generation.seed }) };
}

export function createInitialWorkspace(): WorkspaceState {
  return {
    generation: DEFAULT_GENERATION_PARAMS,
    algorithm: DEFAULT_BMSSP_PARAMETERS,
    document: buildDocument(DEFAULT_GENERATION_PARAMS),
  };
}

/**
 * Pure state transitions. All graph surgery is delegated to `core/graph/edits`
 * so this reducer stays a dispatch table rather than a second implementation.
 */
export function workspaceReducer(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case "generation/patch":
      return { ...state, generation: { ...state.generation, ...action.patch } };
    case "algorithm/patch":
      return { ...state, algorithm: { ...state.algorithm, ...action.patch } };
    case "graph/regenerate":
      return { ...state, document: buildDocument(state.generation) };
    case "graph/relayout":
      return {
        ...state,
        document: {
          ...state.document,
          positions: defaultLayout.compute(state.document.topology, { seed: action.seed }),
        },
      };
    case "vertex/add":
      return withReadableDocument(state, addVertex(state.document, action.at));
    case "vertex/remove":
      return withDocument(state, removeVertex(state.document, action.id));
    case "vertex/move":
      return withDocument(state, moveVertex(state.document, action.id, action.to));
    case "vertex/setSource":
      return withDocument(state, setSource(state.document, action.id));
    case "edge/add":
      return withReadableDocument(state, addEdge(state.document, action.u, action.v, action.weight));
    case "edge/remove":
      return withDocument(state, removeEdgeAt(state.document, action.index));
    case "edge/setWeight":
      return withReadableDocument(state, setEdgeWeight(state.document, action.index, action.weight));
    case "graph/import": {
      const { topology } = action.document;
      const generation = {
        ...state.generation,
        ...action.generation,
        order: topology.order,
        size: topology.edges.length,
        source: topology.source,
      };
      const algorithm = action.algorithm ? { ...state.algorithm, ...action.algorithm } : state.algorithm;
      // A file's own drawing is kept, except where something in it would be
      // hidden: those vertices are nudged until every weight is readable.
      const positions = makeReadable(topology, action.document.positions, { seed: generation.seed });
      const document = positions === action.document.positions ? action.document : { topology, positions };
      return { ...state, document, generation, algorithm };
    }
    default:
      return state;
  }
}

const withDocument = (state: WorkspaceState, document: GraphDocument): WorkspaceState =>
  document === state.document ? state : { ...state, document };

/**
 * An edit that adds something to draw (a vertex, an edge, a wider weight)
 * nudges whatever it would hide out of the way. Dragging a vertex does not:
 * where the user puts a vertex is up to them.
 */
const withReadableDocument = (state: WorkspaceState, document: GraphDocument): WorkspaceState => {
  if (document === state.document) return state;
  const positions = makeReadable(document.topology, document.positions, { seed: state.generation.seed });
  return { ...state, document: positions === document.positions ? document : { ...document, positions } };
};

/** Default weight for a hand-drawn edge: the midpoint of the generator's range. */
export const defaultEdgeWeight = (generation: GenerationParams): number =>
  Math.round((generation.weightMin + generation.weightMax) / 2);
