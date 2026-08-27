import { useMemo, useRef } from "react";
import { ALGORITHM_ORDER, LISTINGS } from "../../core/listings/code";
import type { AlgorithmName } from "../../core/trace/types";
import { useCurrentStep } from "../../hooks/useCurrentStep";
import { useDebuggerControls } from "../../hooks/useDebuggerControls";
import { useScrollIntoView } from "../../hooks/useScrollIntoView";
import { useSession, useTrace, useWorkspace } from "../../hooks/useAppState";
import { buildCodeLines } from "../../view/codeView";
import { Panel } from "../ui/Panel";
import { TabBar } from "../ui/TabBar";
import { CodeLineRow } from "./CodeLineRow";
import styles from "./debugger.module.css";

const TABS = ALGORITHM_ORDER.map((name) => ({ value: name, label: LISTINGS[name].title }));

/**
 * Shows the pseudocode with the executing line highlighted and live values
 * pinned to the symbols on it. The reader can tab to another procedure's
 * listing; values are then withheld, because the locals on screen belong to a
 * different frame.
 */
export function CodeViewer() {
  const trace = useTrace();
  const { pinnedListing } = useSession();
  const { document } = useWorkspace();
  const { step } = useCurrentStep();
  const controls = useDebuggerControls();
  const listingRef = useRef<HTMLDivElement | null>(null);

  const frame = step ? trace.frames[step.frameId] : undefined;
  const algorithm: AlgorithmName = pinnedListing ?? frame?.algorithm ?? "BMSSP";
  const listing = LISTINGS[algorithm];
  const onCurrent = frame?.algorithm === algorithm;

  const lines = useMemo(
    () => buildCodeLines(listing, step, onCurrent, document.topology.edges),
    [listing, step, onCurrent, document.topology.edges],
  );

  useScrollIntoView(listingRef, "[data-active]", step?.index);

  return (
    <Panel className={styles.codePanel}>
      <div className={styles.panelHead}>
        <TabBar bare options={TABS} value={algorithm} onChange={controls.pinListing} label="Procedure" />
        <span className={styles.caption}>
          {onCurrent ? listing.caption : `${listing.caption} · not on stack`}
        </span>
      </div>
      <div className={styles.listing} ref={listingRef}>
        {lines.map((line) => (
          <CodeLineRow key={line.number} line={line} />
        ))}
      </div>
    </Panel>
  );
}
