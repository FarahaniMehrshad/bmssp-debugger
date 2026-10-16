import type { Granularity } from "../trace/navigation";
import type { TraceStep } from "../trace/types";
import type { Alignment } from "./alignment";

/**
 * True when either side *arrives* at a major step at `position` — a side that
 * is merely holding on a major step it reached earlier does not count, or the
 * waiting side would stop playback at every position.
 */
export function isMajorPosition(
  alignment: Alignment,
  left: readonly TraceStep[],
  right: readonly TraceStep[],
  position: number,
): boolean {
  const here = alignment.at(position);
  const before = position > 0 ? alignment.at(position - 1) : { left: -1, right: -1 };
  const arrived = (steps: readonly TraceStep[], now: number, prev: number) =>
    now !== prev && now >= 0 && steps[now]?.major === true;
  return arrived(left, here.left, before.left) || arrived(right, here.right, before.right);
}

/** One press of step on the shared scrubber; mirrors `advance` for a single trace. */
export function advancePosition(
  alignment: Alignment,
  left: readonly TraceStep[],
  right: readonly TraceStep[],
  position: number,
  direction: 1 | -1,
  granularity: Granularity,
): number {
  const last = alignment.length - 1;
  if (last < 0) return 0;
  let next = position + direction;
  if (granularity === "operation") {
    while (next > 0 && next < last && !isMajorPosition(alignment, left, right, next)) next += direction;
  }
  return Math.max(0, Math.min(last, next));
}
