import type { TraceStep } from "../../core/trace/types";
import { palette } from "../../styles/palette";
import type { StructurePair } from "../../view/structureSnapshots";
import { HeapView, QueueView, type StructureMarks } from "../debugger/StructureViews";
import { Panel, PanelHeader, PanelTitle } from "../ui/Panel";
import styles from "./calltrace.module.css";

interface StructurePanelProps {
  readonly pairs: readonly StructurePair[];
}

/**
 * The selected bar's data structures, beside its two graphs: every D and H in
 * play, each as it stood before the bar and after it. The before side strikes
 * out what is about to leave; the after side marks what arrived and what got
 * a smaller key.
 */
export function StructurePanel({ pairs }: StructurePanelProps) {
  return (
    <Panel className={styles.structurePanel}>
      <PanelHeader>
        <PanelTitle>Data structures</PanelTitle>
        {pairs.length > 0 && (
          <span className={styles.structureKey}>
            <span className={styles.keyAdded}>new</span>
            <span className={styles.keyLowered}>key ↓</span>
            <span className={styles.keyRemoved}>left</span>
          </span>
        )}
      </PanelHeader>
      <div className={styles.structureBody}>
        {pairs.length === 0 ? (
          <p className={styles.structureNone}>no D or heap in scope for this bar</p>
        ) : (
          pairs.map((pair) => <StructureCard key={`${pair.kind}${pair.owner}`} pair={pair} />)
        )}
      </div>
    </Panel>
  );
}

function StructureCard({ pair }: { readonly pair: StructurePair }) {
  const { added, removed, lowered } = pair.changes;
  return (
    <section className={styles.structureCard}>
      <h4 className={styles.structureName}>{pair.name}</h4>
      {pair.scope !== "" && <div className={styles.structureScope}>{pair.scope}</div>}
      <StructureSide
        label="Before"
        accent={palette.frontier}
        pair={pair}
        step={pair.before}
        marks={{ removed }}
      />
      <StructureSide
        label="After"
        accent={palette.complete}
        pair={pair}
        step={pair.after}
        marks={{ added, lowered }}
        delta={`+${added.size} −${removed.size}${lowered.size > 0 ? ` ↓${lowered.size}` : ""}`}
      />
    </section>
  );
}

interface StructureSideProps {
  readonly label: string;
  readonly accent: string;
  readonly pair: StructurePair;
  readonly step: TraceStep;
  readonly marks: StructureMarks;
  readonly delta?: string;
}

function StructureSide({ label, accent, pair, step, marks, delta }: StructureSideProps) {
  const snapshot =
    pair.kind === "D" ? (
      step.queue && <QueueView queue={step.queue} marks={marks} compact />
    ) : (
      step.heap && <HeapView heap={step.heap} marks={marks} compact />
    );
  return (
    <div className={styles.structureSide}>
      <div className={styles.sideHead}>
        <span className={styles.sideLabel} style={{ color: accent }}>
          {label}
        </span>
        <span className={styles.structureStep}>
          s{step.index} · {step.algorithm} L{step.line}
        </span>
        {delta && <span className={styles.structureDelta}>{delta}</span>}
      </div>
      {snapshot || <p className={styles.structureNone}>not created yet</p>}
    </div>
  );
}
