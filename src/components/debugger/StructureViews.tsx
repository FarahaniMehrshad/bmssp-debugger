import { useMemo } from "react";
import { formatKey } from "../../core/graph/pathKey";
import type { VertexId } from "../../core/graph/types";
import type { BlockSnapshot } from "../../core/structures/BoundedBatchQueue";
import type { HeapSnapshot } from "../../core/structures/PriorityQueue";
import {
  buildHeapRows,
  buildInsertedBlocks,
  buildPrependedBlocks,
  type BlockView,
} from "../../view/structureView";
import styles from "./debugger.module.css";

/**
 * Vertices to call out in a structure drawn as one side of a before/after
 * pair: on the before side the ones about to leave, on the after side the
 * ones that arrived or whose key dropped.
 */
export interface StructureMarks {
  readonly removed?: ReadonlySet<VertexId>;
  readonly added?: ReadonlySet<VertexId>;
  readonly lowered?: ReadonlySet<VertexId>;
}

const markClass = (vertex: VertexId, marks: StructureMarks | undefined): string =>
  marks?.added?.has(vertex)
    ? styles.markAdded
    : marks?.lowered?.has(vertex)
      ? styles.markLowered
      : marks?.removed?.has(vertex)
        ? styles.markRemoved
        : "";

interface QueueViewProps {
  readonly queue: BlockSnapshot;
  readonly marks?: StructureMarks;
  readonly compact?: boolean;
}

/** The Lemma 3.3 structure D, drawn as its two zones. */
export function QueueView({ queue, marks, compact }: QueueViewProps) {
  const prepended = useMemo(() => buildPrependedBlocks(queue), [queue]);
  const inserted = useMemo(() => buildInsertedBlocks(queue), [queue]);

  return (
    <div className={compact ? styles.compact : undefined}>
      <div className={styles.queueStats}>
        <span>
          M = <strong>{queue.capacity}</strong>
        </span>
        <span>
          upper bound B = <strong style={{ color: "var(--amber)" }}>{formatKey(queue.upperBound)}</strong>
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
            <BlockCard key={index} block={block} variant="prepended" marks={marks} />
          ))
        )}
      </div>

      <h4 className={styles.zoneTitle}>Zone D₁ · inserted, blocks carry upper bounds</h4>
      <div className={styles.blockRow}>
        {inserted.map((block, index) => (
          <BlockCard key={index} block={block} variant="inserted" marks={marks} />
        ))}
      </div>
    </div>
  );
}

function BlockCard({
  block,
  variant,
  marks,
}: {
  readonly block: BlockView;
  readonly variant: "prepended" | "inserted";
  readonly marks: StructureMarks | undefined;
}) {
  const variantClass = variant === "prepended" ? styles.blockPrepended : styles.blockInserted;
  return (
    <div className={[styles.block, variantClass].join(" ")}>
      <div className={styles.blockTitle}>{block.title}</div>
      <div className={styles.blockItems}>
        {block.items.length === 0 ? (
          <span className={styles.empty}>—</span>
        ) : (
          block.items.map((item) => (
            <span className={[styles.item, markClass(item.vertex, marks)].join(" ")} key={item.vertex}>
              {item.text}
            </span>
          ))
        )}
      </div>
    </div>
  );
}

interface HeapViewProps {
  readonly heap: HeapSnapshot;
  readonly marks?: StructureMarks;
  readonly compact?: boolean;
}

/** A binary heap, sliced into rows of 1, 2, 4 ... so it reads as a tree. */
export function HeapView({ heap, marks, compact }: HeapViewProps) {
  const rows = useMemo(() => buildHeapRows(heap), [heap]);
  return (
    <div className={compact ? styles.compact : undefined}>
      <p className={styles.heapCaption}>
        {heap.length === 0 ? "heap empty" : `${heap.length} entries · array order, min at root`}
      </p>
      {rows.map((row, rowIndex) => (
        <div className={styles.heapRow} key={rowIndex}>
          {row.map((cell) => (
            <div
              key={cell.vertex}
              className={[styles.heapCell, cell.isRoot ? styles.heapCellRoot : "", markClass(cell.vertex, marks)].join(" ")}
            >
              <div className={styles.heapKey}>{cell.key}</div>
              <div className={styles.heapValue}>{cell.value}</div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
