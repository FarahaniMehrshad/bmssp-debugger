import type { TraceStep } from "../trace/types";

/**
 * How two traces share one scrubber on the Compare screen.
 *
 * - `lockstep` — position p is step p on both sides; the shorter run waits at
 *   its last step. Shows the raw difference in step counts.
 * - `progress` — both sides sit at the same fraction of their own run, so they
 *   start and finish together.
 * - `settled` — both sides are held at the same number of settled vertices:
 *   whichever side is behind advances, so neither runs past the other's next
 *   milestone. Every step of both runs is visited.
 */
export type SyncMode = "lockstep" | "progress" | "settled";

export const SYNC_MODES: readonly SyncMode[] = ["lockstep", "progress", "settled"];

export type Side = "left" | "right";

/** Step indices into each trace; -1 only when that trace has no steps. */
export interface AlignedSteps {
  readonly left: number;
  readonly right: number;
}

export interface Alignment {
  readonly mode: SyncMode;
  /** Number of positions on the shared scrubber. */
  readonly length: number;
  /** Steps shown at `position`, clamped to the scrubber's range. */
  at(position: number): AlignedSteps;
  /** First position at which `side` shows `stepIndex` (clamped), for jumping from one side. */
  positionOf(side: Side, stepIndex: number): number;
}

/** What the canvas paints as settled at this step. Never decreases within a trace. */
export const settledCount = (step: TraceStep): number => step.settled.length;

export function alignTraces(
  left: readonly TraceStep[],
  right: readonly TraceStep[],
  mode: SyncMode,
): Alignment {
  const [leftIndex, rightIndex] = buildIndex(left, right, mode);
  const length = leftIndex.length;

  return {
    mode,
    length,
    at(position) {
      if (length === 0) return { left: -1, right: -1 };
      const p = clampIndex(position, length);
      return { left: leftIndex[p], right: rightIndex[p] };
    },
    positionOf(side, stepIndex) {
      if (length === 0) return 0;
      const index = side === "left" ? leftIndex : rightIndex;
      return firstAtLeast(index, stepIndex);
    },
  };
}

function buildIndex(
  left: readonly TraceStep[],
  right: readonly TraceStep[],
  mode: SyncMode,
): [Int32Array, Int32Array] {
  const nL = left.length;
  const nR = right.length;
  if (nL === 0 && nR === 0) return [new Int32Array(0), new Int32Array(0)];

  if (mode === "settled") return mergeBySettled(left, right);

  const length = Math.max(nL, nR);
  const leftIndex = new Int32Array(length);
  const rightIndex = new Int32Array(length);
  for (let p = 0; p < length; p++) {
    if (mode === "lockstep") {
      leftIndex[p] = Math.min(p, nL - 1);
      rightIndex[p] = Math.min(p, nR - 1);
    } else {
      const fraction = length === 1 ? 1 : p / (length - 1);
      leftIndex[p] = Math.round(fraction * (nL - 1));
      rightIndex[p] = Math.round(fraction * (nR - 1));
    }
  }
  return [leftIndex, rightIndex];
}

/**
 * Merge walk keyed on settled count: from (i, j), advance the side whose next
 * step settles fewer vertices; advance both on a tie; once a side has ended,
 * only the other moves.
 */
function mergeBySettled(
  left: readonly TraceStep[],
  right: readonly TraceStep[],
): [Int32Array, Int32Array] {
  const nL = left.length;
  const nR = right.length;
  const capacity = Math.max(1, nL + nR);
  const leftIndex = new Int32Array(capacity);
  const rightIndex = new Int32Array(capacity);
  const next = (steps: readonly TraceStep[], i: number): number =>
    i + 1 < steps.length ? settledCount(steps[i + 1]) : Infinity;

  let i = nL > 0 ? 0 : -1;
  let j = nR > 0 ? 0 : -1;
  let length = 0;
  for (;;) {
    leftIndex[length] = i;
    rightIndex[length] = j;
    length++;
    const nextLeft = next(left, i);
    const nextRight = next(right, j);
    if (nextLeft === Infinity && nextRight === Infinity) break;
    if (nextLeft <= nextRight) i++;
    if (nextRight <= nextLeft) j++;
  }
  return [leftIndex.slice(0, length), rightIndex.slice(0, length)];
}

function clampIndex(position: number, length: number): number {
  if (!Number.isFinite(position)) return position > 0 ? length - 1 : 0;
  return Math.max(0, Math.min(length - 1, Math.floor(position)));
}

/** Smallest p with index[p] ≥ target; index is non-decreasing. */
function firstAtLeast(index: Int32Array, target: number): number {
  let lo = 0;
  let hi = index.length - 1;
  if ((index[hi]) < target) return hi;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((index[mid]) < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
