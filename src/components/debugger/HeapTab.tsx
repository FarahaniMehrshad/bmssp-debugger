import { useMemo } from "react";
import { useCurrentStep } from "../../hooks/useCurrentStep";
import { useSession } from "../../hooks/useAppState";
import { buildHeapRows } from "../../view/structureView";
import styles from "./debugger.module.css";

/** The priority heap H, sliced into rows of 1, 2, 4 ... so it reads as a tree. */
export function HeapTab() {
  const { screen } = useSession();
  const { step } = useCurrentStep();
  const heap = step?.heap ?? null;
  const rows = useMemo(() => buildHeapRows(heap), [heap]);

  const caption = !heap
    ? screen === "dijkstra"
      ? "heap not initialized yet"
      : "no BaseCase on the stack"
    : heap.length === 0
      ? "heap empty"
      : `${heap.length} entries · array order, min at root`;

  return (
    <div>
      <p className={styles.heapCaption}>{caption}</p>
      {rows.map((row, rowIndex) => (
        <div className={styles.heapRow} key={rowIndex}>
          {row.map((cell) => (
            <div
              key={cell.key}
              className={[styles.heapCell, cell.isRoot ? styles.heapCellRoot : ""].join(" ")}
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
