import { useEffect, useMemo } from "react";
import { alignTraces, type Alignment, type SyncMode } from "../core/compare/alignment";
import { advancePosition } from "../core/compare/navigation";
import type { Granularity } from "../core/trace/navigation";
import type { Trace, TraceStep } from "../core/trace/types";
import { useDijkstraTrace, useSession, useSessionDispatch, useTrace } from "./useAppState";
import { PLAYBACK_INTERVAL_MS } from "./usePlayback";

export interface Comparison {
  /** Dijkstra — the left pane. */
  readonly dijkstra: Trace;
  /** BMSSP — the right pane. */
  readonly bmssp: Trace;
  readonly alignment: Alignment;
  /** Session position clamped against the alignment. */
  readonly position: number;
  readonly lastPosition: number;
  readonly dijkstraStep: TraceStep | null;
  readonly bmsspStep: TraceStep | null;
}

/**
 * Resolves the Compare screen's scrubber against both traces. Like
 * `useCurrentStep`, clamping happens here so an edit that shortens a trace
 * lands at its end instead of reading out of range.
 */
export function useComparison(): Comparison {
  const dijkstra = useDijkstraTrace();
  const bmssp = useTrace();
  const { syncMode, comparePosition } = useSession();

  const alignment = useMemo(
    () => alignTraces(dijkstra.steps, bmssp.steps, syncMode),
    [dijkstra, bmssp, syncMode],
  );

  return useMemo(() => {
    const lastPosition = Math.max(0, alignment.length - 1);
    const position = Math.min(comparePosition, lastPosition);
    const at = alignment.at(position);
    return {
      dijkstra,
      bmssp,
      alignment,
      position,
      lastPosition,
      dijkstraStep: dijkstra.steps[at.left] ?? null,
      bmsspStep: bmssp.steps[at.right] ?? null,
    };
  }, [dijkstra, bmssp, alignment, comparePosition]);
}

export interface CompareControls {
  readonly toStart: () => void;
  readonly toEnd: () => void;
  readonly forward: () => void;
  readonly backward: () => void;
  readonly gotoPosition: (position: number) => void;
  readonly togglePlay: () => void;
  readonly setGranularity: (granularity: Granularity) => void;
  /** Switches mode while keeping BMSSP on the step it is showing. */
  readonly setSyncMode: (mode: SyncMode) => void;
}

export function useCompareControls(): CompareControls {
  const comparison = useComparison();
  const dispatch = useSessionDispatch();
  const { granularity, playing } = useSession();

  return useMemo(() => {
    const { alignment, dijkstra, bmssp, position, lastPosition } = comparison;
    const goto = (next: number) => dispatch({ type: "compare/goto", position: next });
    const step = (direction: 1 | -1) =>
      goto(advancePosition(alignment, dijkstra.steps, bmssp.steps, position, direction, granularity));
    return {
      toStart: () => goto(0),
      toEnd: () => goto(lastPosition),
      forward: () => step(1),
      backward: () => step(-1),
      gotoPosition: goto,
      togglePlay: () => dispatch({ type: "playback/set", playing: !playing }),
      setGranularity: (next) => dispatch({ type: "granularity/set", granularity: next }),
      setSyncMode: (mode) => {
        const anchor = alignment.at(position).right;
        const next = alignTraces(dijkstra.steps, bmssp.steps, mode);
        dispatch({ type: "compare/sync", mode, position: next.positionOf("right", anchor) });
      },
    };
  }, [comparison, dispatch, granularity, playing]);
}

/** Auto-advance for the Compare screen; the debugger has its own `usePlayback`. */
export function useComparePlayback(): void {
  const { playing, granularity, screen } = useSession();
  const dispatch = useSessionDispatch();
  const { alignment, dijkstra, bmssp, position, lastPosition } = useComparison();

  useEffect(() => {
    if (!playing || screen !== "compare") return;
    if (position >= lastPosition) {
      dispatch({ type: "playback/set", playing: false });
      return;
    }
    const timer = window.setTimeout(() => {
      dispatch({
        type: "compare/goto",
        position: advancePosition(alignment, dijkstra.steps, bmssp.steps, position, 1, granularity),
      });
    }, PLAYBACK_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [playing, screen, position, lastPosition, granularity, alignment, dijkstra, bmssp, dispatch]);
}
