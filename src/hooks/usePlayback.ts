import { useEffect } from "react";
import { advance } from "../core/trace/navigation";
import { useSession, useSessionDispatch, useTrace } from "./useAppState";
import { useCurrentStep } from "./useCurrentStep";

export const PLAYBACK_INTERVAL_MS = 260;

/**
 * Drives automatic stepping. The timer is re-created on every tick because the
 * step index it depends on changes each time; this keeps the effect honest
 * about its dependencies rather than reading state through a ref.
 */
export function usePlayback(): void {
  const trace = useTrace();
  const { playing, granularity, screen } = useSession();
  const dispatch = useSessionDispatch();
  const { index, lastIndex } = useCurrentStep();

  useEffect(() => {
    if (!playing || (screen !== "debugger" && screen !== "dijkstra")) return;
    if (index >= lastIndex) {
      dispatch({ type: "playback/set", playing: false });
      return;
    }
    const timer = window.setTimeout(() => {
      dispatch({ type: "step/goto", index: advance(trace.steps, index, 1, granularity) });
    }, PLAYBACK_INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [playing, screen, index, lastIndex, granularity, trace, dispatch]);
}
