import { useMemo } from "react";
import { formatNumber } from "../../core/util/format";
import { useCurrentStep } from "../../hooks/useCurrentStep";
import { buildInsertedBlocks, buildPrependedBlocks, type BlockView } from "../../view/structureView";
import styles from "./debugger.module.css";

/** The Lemma 3.3 structure D, drawn as its two zones. */
export function QueueTab() {
  const { step } = useCurrentStep();
  const queue = step?.queue ?? null;

  const prepended = useMemo(() => buildPrependedBlocks(queue), [queue]);
  const inserted = useMemo(() => buildInsertedBlocks(queue), [queue]);

  if (!queue) return <p className={styles.empty}>no BMSSP level with a D on the stack</p>;

  return (
    <div>
      <div className={styles.queueStats}>
        <span>
          M = <strong>{queue.capacity}</strong>
        </span>
        <span>
          upper bound B = <strong style={{ color: "var(--amber)" }}>{formatNumber(queue.upperBound)}</strong>
        </span>
        <span>
          |D| = <strong>{queue.size}</strong>
        </span>
      </div>

      <h4 className={styles.zoneTitle}>Zone D₀ · batch-prepended (smallest)</h4>
      <div className={styles.blockRow}>
        {prepended.length === 0 ? (
          <span className={styles.empty}>empty</span>
        ) : (
          prepended.map((block, index) => (
            <BlockCard key={index} block={block} variant="prepended" />
          ))
        )}
      </div>

      <h4 className={styles.zoneTitle}>Zone D₁ · inserted, blocks carry upper bounds</h4>
      <div className={styles.blockRow}>
        {inserted.map((block, index) => (
          <BlockCard key={index} block={block} variant="inserted" />
        ))}
      </div>
    </div>
  );
}

function BlockCard({
  block,
  variant,
}: {
  readonly block: BlockView;
  readonly variant: "prepended" | "inserted";
}) {
  const variantClass = variant === "prepended" ? styles.blockPrepended : styles.blockInserted;
  return (
    <div className={[styles.block, variantClass].join(" ")}>
      <div className={styles.blockTitle}>{block.title}</div>
      <div className={styles.blockItems}>
        {block.items.map((item) => (
          <span className={styles.item} key={item}>
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}
