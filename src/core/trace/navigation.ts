import type { TraceStep } from "./types";

/** How far one press of "step" moves. */
export type Granularity = "operation" | "line";

const clampIndex = (steps: readonly TraceStep[], index: number): number =>
  Math.max(0, Math.min(steps.length - 1, index));

/**
 * All stepping is index arithmetic over an immutable step list — no execution
 * is re-run and nothing mutates, so stepping backwards is exactly as cheap as
 * stepping forwards.
 */
export function advance(
  steps: readonly TraceStep[],
  index: number,
  direction: 1 | -1,
  granularity: Granularity,
): number {
  if (steps.length === 0) return 0;
  let next = index + direction;
  if (granularity === "operation") {
    while (next > 0 && next < steps.length - 1 && !steps[next]?.major) next += direction;
  }
  return clampIndex(steps, next);
}

/** First step strictly deeper than the current one (entering a call). */
export function stepInto(steps: readonly TraceStep[], index: number): number {
  const depth = steps[index]?.stack.length;
  if (depth === undefined) return index;
  let next = index + 1;
  while (next < steps.length && (steps[next] as TraceStep).stack.length <= depth) next++;
  return clampIndex(steps, next);
}

/** First step strictly shallower than the current one (leaving a call). */
export function stepOut(steps: readonly TraceStep[], index: number): number {
  const depth = steps[index]?.stack.length;
  if (depth === undefined) return index;
  let next = index + 1;
  while (next < steps.length && (steps[next] as TraceStep).stack.length >= depth) next++;
  return clampIndex(steps, next);
}

/** Next step at the same depth, skipping any nested calls. */
export function stepOver(
  steps: readonly TraceStep[],
  index: number,
  granularity: Granularity,
): number {
  const depth = steps[index]?.stack.length;
  if (depth === undefined) return index;
  let next = index + 1;
  while (next < steps.length && (steps[next] as TraceStep).stack.length > depth) next++;
  if (granularity === "operation") {
    while (next > 0 && next < steps.length - 1 && !steps[next]?.major) next++;
  }
  return clampIndex(steps, next);
}

export function stepAt(steps: readonly TraceStep[], index: number): TraceStep | null {
  if (steps.length === 0) return null;
  return steps[clampIndex(steps, index)] ?? null;
}
