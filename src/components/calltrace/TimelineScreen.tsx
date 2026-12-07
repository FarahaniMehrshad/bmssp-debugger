import { useMemo, useState, type ReactNode } from "react";
import { vertexLabel } from "../../core/graph/labels";
import type { Trace } from "../../core/trace/types";
import { useSession, useSessionDispatch } from "../../hooks/useAppState";
import type { Screen } from "../../state/sessionSlice";
import type { TracedAlgorithm } from "../../view/traceExport";
import { palette } from "../../styles/palette";
import {
  callAtStep,
  diffSnapshots,
  fullWindow,
  settledNotReturned,
  summarizeVertices,
  type CallTimeline,
  type StepWindow,
} from "../../view/callTraceView";
import { structurePairs } from "../../view/structureSnapshots";
import { GraphCanvas } from "../graph/GraphCanvas";
import { Panel, PanelHeader, PanelTitle } from "../ui/Panel";
import ui from "../ui/ui.module.css";
import { FlameChart } from "./FlameChart";
import { FlameMinimap } from "./FlameMinimap";
import { StructurePanel } from "./StructurePanel";
import { TraceExportControls } from "./TraceExportControls";
import styles from "./calltrace.module.css";

const IMPROVED_SHOWN = 6;

export interface LegendEntry {
  readonly label: string;
  readonly color: string;
  /** Drawn as a dashed outline rather than a filled swatch. */
  readonly dashed?: boolean;
}

interface TimelineScreenProps {
  readonly algorithm: TracedAlgorithm;
  readonly trace: Trace;
  readonly timeline: CallTimeline;
  readonly title: string;
  /** What one bar is, for the header count: "calls", "bars". */
  readonly unit: string;
  readonly legend: readonly LegendEntry[];
  /** Screen that "Open in debugger" switches to. */
  readonly debuggerScreen: Screen;
  readonly beforeTitle: string;
  readonly afterTitle: string;
  /** Drawn at the start of the timeline's header: the BMSSP / Dijkstra switch. */
  readonly switcher?: ReactNode;
}

/**
 * A trace as a flame chart over steps, with the graph as it stood when the
 * selected bar began and just after it ended. The Trace screen shows it for
 * BMSSP or for Dijkstra, each with its own timeline and legend.
 */
export function TimelineScreen({
  algorithm,
  trace,
  timeline,
  title,
  unit,
  legend,
  debuggerScreen,
  beforeTitle,
  afterTitle,
  switcher,
}: TimelineScreenProps) {
  const session = useSession();
  const dispatch = useSessionDispatch();

  // Both pieces of local state are tagged with the timeline they belong to,
  // so a new trace (the graph was edited) quietly drops them.
  const [picked, setPicked] = useState<{ timeline: typeof timeline; id: number } | null>(null);
  const [view, setView] = useState<{ timeline: typeof timeline; window: StepWindow } | null>(null);

  // Until the reader picks a call, follow the debugger's position.
  const selectedId =
    picked && picked.timeline === timeline
      ? picked.id
      : (callAtStep(timeline, session.stepIndex)?.id ?? 0);
  const stepWindow =
    view && view.timeline === timeline ? view.window : fullWindow(timeline.totalSteps);
  const setWindow = (next: StepWindow) => setView({ timeline, window: next });
  const zoomed = stepWindow.from > 0 || stepWindow.to < timeline.totalSteps;

  const selected = timeline.calls[selectedId] ?? null;
  const before = selected ? (trace.steps[selected.beforeStep] ?? null) : null;
  const after = selected ? (trace.steps[selected.afterStep] ?? null) : null;
  const diff = useMemo(() => diffSnapshots(before, after), [before, after]);
  const structures = useMemo(() => structurePairs(trace, selected), [trace, selected]);
  const keptBack = useMemo(
    () => (selected ? settledNotReturned(trace, selected) : []),
    [trace, selected],
  );

  const select = (id: number) => {
    setPicked({ timeline, id });
    const call = timeline.calls[id];
    if (call) dispatch({ type: "step/goto", index: call.beforeStep });
  };

  const openInDebugger = () => {
    if (!selected) return;
    dispatch({ type: "step/goto", index: selected.beforeStep });
    dispatch({ type: "screen/set", screen: debuggerScreen });
  };

  return (
    <div className={styles.screen}>
      <Panel className={styles.timelinePanel}>
        <PanelHeader>
          {switcher}
          <PanelTitle>{title}</PanelTitle>
          <span className={styles.legend}>
            {legend.map((item) => (
              <span key={item.label} className={styles.legendItem}>
                <span
                  className={item.dashed ? [styles.swatch, styles.swatchPartial].join(" ") : styles.swatch}
                  style={item.dashed ? undefined : { background: item.color, borderColor: item.color }}
                />
                {item.label}
              </span>
            ))}
          </span>
          <span className={styles.hint}>
            {timeline.calls.length} {unit} · wheel to zoom · drag to pan · arrow keys move · Enter
            opens the debugger
          </span>
          {zoomed && (
            <button
              type="button"
              className={[ui.action, ui.actionSecondary, styles.fit].join(" ")}
              onClick={() => setWindow(fullWindow(timeline.totalSteps))}
            >
              Show all
            </button>
          )}
          <TraceExportControls algorithm={algorithm} trace={trace} timeline={timeline} />
        </PanelHeader>
        <FlameChart
          timeline={timeline}
          window={stepWindow}
          onWindow={setWindow}
          selectedId={selectedId}
          onSelect={select}
          onOpen={openInDebugger}
          cursorStep={session.stepIndex}
        />
        <FlameMinimap timeline={timeline} window={stepWindow} onWindow={setWindow} />
      </Panel>

      {selected && (
        <div className={styles.summary}>
          <span className={styles.signature} style={{ color: selected.color }}>
            {selected.callLabel}
          </span>
          <span className={styles.returns}>← {selected.returnLabel}</span>
          <span className={styles.meta}>
            steps {selected.beforeStep}–{selected.afterStep}
          </span>
          <span className={styles.meta} title="Tentative distances that dropped between the two snapshots">
            d̂ improved:{" "}
            <strong>
              {diff.improved.length === 0
                ? "none"
                : diff.improved
                    .slice(0, IMPROVED_SHOWN)
                    .map((d) => `${vertexLabel(d.vertex)} ${d.from}→${d.to}`)
                    .join(", ") +
                  (diff.improved.length > IMPROVED_SHOWN
                    ? ` +${diff.improved.length - IMPROVED_SHOWN} more`
                    : "")}
            </strong>
          </span>
          <span className={styles.meta} title="Vertices whose distance became final between the two snapshots">
            settled: <strong>{summarizeVertices(diff.settled)}</strong>
          </span>
          {keptBack.length > 0 && (
            <span
              className={[styles.meta, styles.keptBack].join(" ")}
              title="Popped by BaseCase, so their distances are final, but not below B′, so not returned in U. The caller puts them back into D and a later call returns them."
            >
              kept back (final, not returned): <strong>{summarizeVertices(keptBack)}</strong>
            </span>
          )}
          <button
            type="button"
            className={[ui.action, ui.actionSecondary, styles.open].join(" ")}
            onClick={openInDebugger}
          >
            Open in debugger
          </button>
        </div>
      )}

      <div className={styles.snapshots}>
        <GraphCanvas replay={{ step: before, title: beforeTitle, accent: palette.frontier }} />
        <GraphCanvas replay={{ step: after, title: afterTitle, accent: palette.complete }} />
        <StructurePanel pairs={structures} />
      </div>
    </div>
  );
}
