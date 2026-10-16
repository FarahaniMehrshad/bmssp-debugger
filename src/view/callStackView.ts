import type { AlgorithmName, Frame, TraceStep } from "../core/trace/types";
import { formatKey } from "../core/graph/pathKey";
import { palette } from "../styles/palette";

export interface CallStackRow {
  readonly frameId: number;
  readonly title: string;
  readonly badge: string;
  readonly returns: string;
  readonly color: string;
  readonly current: boolean;
  readonly live: boolean;
  readonly jumpTo: number;
}

const COLOR_BY_ALGORITHM: Record<AlgorithmName, string> = {
  BMSSP: palette.frontier,
  FindPivots: palette.witness,
  BaseCase: palette.complete,
  Dijkstra: palette.baseline,
};

/** Walks the call tree in execution order, marking what is still on the stack. */
export function buildCallStackRows(
  frames: readonly Frame[],
  step: TraceStep | null,
): CallStackRow[] {
  if (frames.length === 0) return [];
  const onStack = new Set(step?.stack ?? []);
  const rows: CallStackRow[] = [];

  const visit = (id: number): void => {
    const frame = frames[id];
    if (!frame) return;
    const args =
      frame.algorithm === "BMSSP"
        ? `l=${frame.args.level}, B=${formatKey(frame.args.bound)}, |S|=${frame.args.sources.length}`
        : `B=${formatKey(frame.args.bound)}, |S|=${frame.args.sources.length}`;

    rows.push({
      frameId: frame.id,
      title: `${"·  ".repeat(frame.depth)}${frame.algorithm}(${args})`,
      badge: frame.status,
      returns: describeReturn(frame),
      color: COLOR_BY_ALGORITHM[frame.algorithm],
      current: step !== null && frame.id === step.frameId,
      live: onStack.has(frame.id),
      jumpTo: frame.start,
    });
    frame.children.forEach(visit);
  };

  visit(0);
  return rows;
}

function describeReturn(frame: Frame): string {
  if (!frame.ret) return "running…";
  if (frame.ret.kind === "pivots") {
    return `→ |P|=${frame.ret.pivots.length}, |W|=${frame.ret.witnesses.length}`;
  }
  return `→ B′=${formatKey(frame.ret.boundPrime)}, |U|=${frame.ret.complete.length}`;
}
