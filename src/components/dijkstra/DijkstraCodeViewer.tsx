import { useMemo, useRef } from "react";
import { LISTINGS } from "../../core/listings/code";
import { useCurrentStep } from "../../hooks/useCurrentStep";
import { useScrollIntoView } from "../../hooks/useScrollIntoView";
import { useWorkspace } from "../../hooks/useAppState";
import { buildCodeLines } from "../../view/codeView";
import { Panel } from "../ui/Panel";
import { CodeLineRow } from "../debugger/CodeLineRow";
import styles from "../debugger/debugger.module.css";

/**
 * Dijkstra pseudocode with the executing line highlighted — same presentation
 * as the BMSSP debugger's CodeViewer, without procedure tabs.
 */
export function DijkstraCodeViewer() {
  const { document } = useWorkspace();
  const { step } = useCurrentStep();
  const listingRef = useRef<HTMLDivElement | null>(null);

  const listing = LISTINGS.Dijkstra;
  const lines = useMemo(
    () => buildCodeLines(listing, step, true, document.topology.edges),
    [listing, step, document.topology.edges],
  );

  useScrollIntoView(listingRef, "[data-active]", step?.index);

  return (
    <Panel className={styles.codePanel}>
      <div className={styles.panelHead}>
        <span className={styles.caption}>{listing.caption}</span>
      </div>
      <div className={styles.listing} ref={listingRef}>
        {lines.map((line) => (
          <CodeLineRow key={line.number} line={line} />
        ))}
      </div>
    </Panel>
  );
}