import { useMemo, type ReactNode } from "react";
import { useDijkstraTrace, useSession, useSessionDispatch, useTrace } from "../../hooks/useAppState";
import type { TraceAlgorithm } from "../../state/sessionSlice";
import { palette } from "../../styles/palette";
import { COLOR_BY_ALGORITHM } from "../../view/callStackView";
import { buildCallTimeline, OWN_STEPS_COLOR } from "../../view/callTraceView";
import { buildDijkstraTimeline, DIJKSTRA_COLORS } from "../../view/dijkstraTimelineView";
import { buildSettleOrder } from "../../view/settleOrder";
import { TabBar } from "../ui/TabBar";
import { TRACK_COLORS } from "./FlameChart";
import { TimelineScreen, type LegendEntry } from "./TimelineScreen";
import styles from "./calltrace.module.css";

const ALGORITHMS = [
  { value: "BMSSP", label: "BMSSP" },
  { value: "Dijkstra", label: "Dijkstra" },
] as const satisfies readonly { value: TraceAlgorithm; label: string }[];

const BMSSP_LEGEND: readonly LegendEntry[] = [
  { label: "BMSSP", color: COLOR_BY_ALGORITHM.BMSSP },
  { label: "FindPivots", color: COLOR_BY_ALGORITHM.FindPivots },
  { label: "BaseCase", color: COLOR_BY_ALGORITHM.BaseCase },
  { label: "while loop", color: palette.pivot },
  { label: "own steps (setup · init · pull · ret)", color: OWN_STEPS_COLOR },
  { label: "partial", color: palette.vertexLabel, dashed: true },
  { label: "▲ settled ahead of a closer vertex", color: TRACK_COLORS.up },
  { label: "▼ settled after a farther one", color: TRACK_COLORS.down },
];

const DIJKSTRA_LEGEND: readonly LegendEntry[] = [
  { label: "run", color: DIJKSTRA_COLORS.run },
  { label: "ExtractMin iteration", color: DIJKSTRA_COLORS.iteration },
  { label: "init / exit", color: DIJKSTRA_COLORS.bookkeeping },
  { label: "edge → Insert", color: DIJKSTRA_COLORS.inserted },
  { label: "edge → DecreaseKey", color: DIJKSTRA_COLORS.decreased },
  { label: "edge, no change", color: DIJKSTRA_COLORS.unchanged },
];

/**
 * One screen for both runs on the current graph, as flame charts over steps.
 * BMSSP: one row per call depth. Dijkstra: the run, each ExtractMin
 * iteration under it, and each edge it relaxes under that. The switch in the
 * timeline's header picks which; everything below follows it.
 */
export function TraceScreen() {
  const { traceAlgorithm } = useSession();
  const dispatch = useSessionDispatch();
  const switcher = (
    <div className={styles.algorithmSwitch}>
      <TabBar
        options={ALGORITHMS}
        value={traceAlgorithm}
        onChange={(algorithm) => dispatch({ type: "trace/algorithm", algorithm })}
        label="Traced algorithm"
      />
    </div>
  );
  return traceAlgorithm === "Dijkstra" ? (
    <DijkstraTimeline switcher={switcher} />
  ) : (
    <BmsspTimeline switcher={switcher} />
  );
}

interface TimelineProps {
  readonly switcher: ReactNode;
}

function BmsspTimeline({ switcher }: TimelineProps) {
  const trace = useTrace();
  const timeline = useMemo(() => buildCallTimeline(trace), [trace]);
  const settleOrder = useMemo(() => buildSettleOrder(trace), [trace]);
  return (
    <TimelineScreen
      algorithm="BMSSP"
      trace={trace}
      timeline={timeline}
      title="Call timeline"
      unit="calls"
      legend={BMSSP_LEGEND}
      debuggerScreen="debugger"
      beforeTitle="Before call"
      afterTitle="After return"
      switcher={switcher}
      settleOrder={settleOrder}
    />
  );
}

function DijkstraTimeline({ switcher }: TimelineProps) {
  const trace = useDijkstraTrace();
  const timeline = useMemo(() => buildDijkstraTimeline(trace), [trace]);
  return (
    <TimelineScreen
      algorithm="Dijkstra"
      trace={trace}
      timeline={timeline}
      title="Dijkstra timeline"
      unit="bars"
      legend={DIJKSTRA_LEGEND}
      debuggerScreen="dijkstra"
      beforeTitle="Before"
      afterTitle="After"
      switcher={switcher}
    />
  );
}
