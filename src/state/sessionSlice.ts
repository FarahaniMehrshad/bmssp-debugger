import type { SyncMode } from "../core/compare/alignment";
import type { VertexId } from "../core/graph/types";
import type { Granularity } from "../core/trace/navigation";
import type { AlgorithmName } from "../core/trace/types";
import { clamp } from "../core/util/format";
import type { PathColoring } from "../view/pathColors";

export type Screen = "studio" | "debugger" | "trace" | "dijkstra" | "compare" | "benchmark";
/** Which run the Trace screen lays out. */
export type TraceAlgorithm = "BMSSP" | "Dijkstra";
export type EditorTool = "move" | "vertex" | "edge" | "delete" | "source";
export type InspectorTab = "variables" | "queue" | "heap" | "stack";

export interface Viewport {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

export const IDENTITY_VIEWPORT: Viewport = { scale: 1, x: 0, y: 0 };

const MIN_SCALE = 0.4;
const MAX_SCALE = 6;

/** Everything about how the user is looking at the run, and nothing about the run. */
export interface SessionState {
  readonly screen: Screen;
  readonly tool: EditorTool;
  readonly pendingEdgeFrom: VertexId | null;
  readonly stepIndex: number;
  readonly granularity: Granularity;
  readonly playing: boolean;
  readonly inspectorTab: InspectorTab;
  /** Listing the reader pinned, overriding the one currently executing. */
  readonly pinnedListing: AlgorithmName | null;
  readonly viewport: Viewport;
  /** How the Compare screen lines up the Dijkstra and BMSSP runs. */
  readonly syncMode: SyncMode;
  /** Position on the Compare screen's shared scrubber. */
  readonly comparePosition: number;
  readonly traceAlgorithm: TraceAlgorithm;
  /** Whether and how the canvas colors the shortest-path tree; shared by every canvas. */
  readonly pathColoring: PathColoring;
}

export const initialSessionState: SessionState = {
  screen: "studio",
  tool: "move",
  pendingEdgeFrom: null,
  stepIndex: 0,
  granularity: "operation",
  playing: false,
  inspectorTab: "variables",
  pinnedListing: null,
  viewport: IDENTITY_VIEWPORT,
  syncMode: "settled",
  comparePosition: 0,
  traceAlgorithm: "BMSSP",
  pathColoring: "off",
};

export type SessionAction =
  | { readonly type: "screen/set"; readonly screen: Screen }
  | { readonly type: "tool/set"; readonly tool: EditorTool }
  | { readonly type: "edge/pendingFrom"; readonly id: VertexId | null }
  | { readonly type: "step/goto"; readonly index: number }
  | { readonly type: "granularity/set"; readonly granularity: Granularity }
  | { readonly type: "playback/set"; readonly playing: boolean }
  | { readonly type: "inspector/set"; readonly tab: InspectorTab }
  | { readonly type: "listing/pin"; readonly algorithm: AlgorithmName | null }
  | { readonly type: "viewport/zoom"; readonly factor: number; readonly cx?: number; readonly cy?: number }
  | { readonly type: "viewport/pan"; readonly x: number; readonly y: number }
  | { readonly type: "viewport/reset" }
  | { readonly type: "compare/goto"; readonly position: number }
  | { readonly type: "paths/mode"; readonly mode: PathColoring }
  /** Switches the Trace screen's run; the step index belongs to the old run, so it starts over. */
  | { readonly type: "trace/algorithm"; readonly algorithm: TraceAlgorithm }
  /** `position` re-anchors the scrubber in the new mode so the reader keeps their place. */
  | { readonly type: "compare/sync"; readonly mode: SyncMode; readonly position: number };

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case "screen/set":
      return { ...state, screen: action.screen, playing: false };
    case "tool/set":
      return { ...state, tool: action.tool, pendingEdgeFrom: null };
    case "edge/pendingFrom":
      return { ...state, pendingEdgeFrom: action.id };
    case "step/goto":
      // Clamped against the trace length by the selector, since the reducer
      // deliberately knows nothing about the trace.
      return { ...state, stepIndex: Math.max(0, action.index), pinnedListing: null };
    case "granularity/set":
      return { ...state, granularity: action.granularity };
    case "playback/set":
      return { ...state, playing: action.playing };
    case "inspector/set":
      return { ...state, inspectorTab: action.tab };
    case "listing/pin":
      return { ...state, pinnedListing: action.algorithm };
    case "viewport/zoom":
      return { ...state, viewport: zoom(state.viewport, action.factor, action.cx, action.cy) };
    case "viewport/pan":
      return { ...state, viewport: { ...state.viewport, x: action.x, y: action.y } };
    case "viewport/reset":
      return { ...state, viewport: IDENTITY_VIEWPORT };
    case "trace/algorithm":
      return action.algorithm === state.traceAlgorithm
        ? state
        : { ...state, traceAlgorithm: action.algorithm, stepIndex: 0, playing: false };
    case "compare/goto":
      // Clamped against the alignment by `useComparison`, like `stepIndex`.
      return { ...state, comparePosition: Math.max(0, action.position) };
    case "paths/mode":
      return { ...state, pathColoring: action.mode };
    case "compare/sync":
      return { ...state, syncMode: action.mode, comparePosition: Math.max(0, action.position) };
    default:
      return state;
  }
}

/** Scales about a fixed point so the graph does not slide out from under the cursor. */
function zoom(viewport: Viewport, factor: number, cx = 500, cy = 350): Viewport {
  const scale = clamp(viewport.scale * factor, MIN_SCALE, MAX_SCALE);
  return {
    scale,
    x: cx - ((cx - viewport.x) / viewport.scale) * scale,
    y: cy - ((cy - viewport.y) / viewport.scale) * scale,
  };
}
