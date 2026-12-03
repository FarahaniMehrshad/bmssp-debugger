import { useMemo } from "react";
import { advance, stepInto, stepOut, stepOver, type Granularity } from "../core/trace/navigation";
import type { InspectorTab } from "../state/sessionSlice";
import type { AlgorithmName } from "../core/trace/types";
import { useActiveTrace, useSession, useSessionDispatch } from "./useAppState";
import { useCurrentStep } from "./useCurrentStep";

export interface DebuggerControls {
  readonly toStart: () => void;
  readonly toEnd: () => void;
  readonly forward: () => void;
  readonly backward: () => void;
  readonly into: () => void;
  readonly over: () => void;
  readonly out: () => void;
  readonly gotoStep: (index: number) => void;
  readonly togglePlay: () => void;
  readonly setGranularity: (granularity: Granularity) => void;
  readonly setInspectorTab: (tab: InspectorTab) => void;
  readonly pinListing: (algorithm: AlgorithmName) => void;
}

/**
 * Turns navigation intent into step indices. The arithmetic itself lives in
 * `core/trace/navigation` and is unit tested without React.
 */
export function useDebuggerControls(): DebuggerControls {
  const trace = useActiveTrace();
  const dispatch = useSessionDispatch();
  const { granularity, playing } = useSession();
  const { index, lastIndex } = useCurrentStep();

  return useMemo(() => {
    const steps = trace.steps;
    const goto = (next: number) => dispatch({ type: "step/goto", index: next });
    return {
      toStart: () => goto(0),
      toEnd: () => goto(lastIndex),
      forward: () => goto(advance(steps, index, 1, granularity)),
      backward: () => goto(advance(steps, index, -1, granularity)),
      into: () => goto(stepInto(steps, index)),
      over: () => goto(stepOver(steps, index, granularity)),
      out: () => goto(stepOut(steps, index)),
      gotoStep: goto,
      togglePlay: () => dispatch({ type: "playback/set", playing: !playing }),
      setGranularity: (next: Granularity) =>
        dispatch({ type: "granularity/set", granularity: next }),
      setInspectorTab: (tab: InspectorTab) => dispatch({ type: "inspector/set", tab }),
      pinListing: (algorithm: AlgorithmName) => dispatch({ type: "listing/pin", algorithm }),
    };
  }, [trace, dispatch, granularity, playing, index, lastIndex]);
}
