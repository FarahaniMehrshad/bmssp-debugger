import { useMemo, useRef } from "react";
import { LISTINGS } from "../../core/listings/code";
import type { Trace, TraceStep } from "../../core/trace/types";
import { useWorkspace } from "../../hooks/useAppState";
import { useScrollIntoView } from "../../hooks/useScrollIntoView";
import { buildCodeLines } from "../../view/codeView";
import { buildPaneStats } from "../../view/compareView";
import { CodeLineRow } from "../debugger/CodeLineRow";
import debuggerStyles from "../debugger/debugger.module.css";
import { GraphCanvas } from "../graph/GraphCanvas";
import { Panel } from "../ui/Panel";
import styles from "./compare.module.css";

interface ComparePaneProps {
  readonly name: string;
  readonly accent: string;
  readonly trace: Trace;
  readonly step: TraceStep | null;
  readonly other: { readonly step: TraceStep | null; readonly name: string };
}

const DELTA_CLASS = {
  ahead: styles.deltaAhead,
  behind: styles.deltaBehind,
  even: styles.deltaEven,
} as const;

/** One algorithm's half of the Compare screen: canvas, live listing, counters. */
export function ComparePane({ name, accent, trace, step, other }: ComparePaneProps) {
  const { document } = useWorkspace();
  const listingRef = useRef<HTMLDivElement | null>(null);

  const frame = step ? trace.frames[step.frameId] : undefined;
  const listing = LISTINGS[frame?.algorithm ?? trace.frames[0]?.algorithm ?? "BMSSP"];
  const lines = useMemo(
    () => buildCodeLines(listing, step, true, document.topology.edges),
    [listing, step, document.topology.edges],
  );
  useScrollIntoView(listingRef, "[data-active]", step?.index);

  const stats = buildPaneStats(step, trace.steps.length, document.topology.order, other);

  return (
    <div className={styles.pane} aria-label={`${name} run`}>
      <GraphCanvas replay={{ step, title: name, accent }} />

      <Panel className={styles.listingPanel}>
        <div className={styles.listingHead}>
          <span style={{ color: accent }}>{listing.title}</span>
          <span className={styles.listingCaption}>{listing.caption}</span>
        </div>
        <div className={debuggerStyles.listing} ref={listingRef}>
          {lines.map((line) => (
            <CodeLineRow key={line.number} line={line} />
          ))}
        </div>
      </Panel>

      <div className={styles.stats}>
        <span className={styles.statMeta}>{stats.progress}</span>
        <span className={styles.statMeta}>{stats.settled}</span>
        {stats.cells.map((cell) => (
          <span key={cell.label} className={styles.statCell} title={cell.title}>
            {cell.label} <strong>{cell.value}</strong>
          </span>
        ))}
        <span className={styles.statSummary}>
          <span>
            ops <strong>{stats.total}</strong>
          </span>
          {stats.delta && (
            <span className={[styles.delta, DELTA_CLASS[stats.delta.tone]].join(" ")}>
              {stats.delta.text}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}
