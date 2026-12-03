import { useMemo } from "react";
import { stepAt } from "../core/trace/navigation";
import type { TraceStep } from "../core/trace/types";
import { useActiveTrace, useSession } from "./useAppState";

export interface CurrentStep {
  readonly step: TraceStep | null;
  readonly index: number;
  readonly lastIndex: number;
}

/**
 * Resolves the session's step index against the current trace.
 *
 * Clamping lives here rather than in the reducer so that editing the graph —
 * which can shorten the trace under a stale index — degrades to "you are now
 * at the end" instead of an out-of-range read.
 */
export function useCurrentStep(): CurrentStep {
  const trace = useActiveTrace();
  const { stepIndex } = useSession();
  return useMemo(() => {
    const lastIndex = Math.max(0, trace.steps.length - 1);
    return {
      step: stepAt(trace.steps, stepIndex),
      index: Math.min(stepIndex, lastIndex),
      lastIndex,
    };
  }, [trace, stepIndex]);
}
