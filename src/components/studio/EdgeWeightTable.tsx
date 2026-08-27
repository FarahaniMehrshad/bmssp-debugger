import { edgeLabel } from "../../core/graph/labels";
import { useWorkspace, useWorkspaceDispatch } from "../../hooks/useAppState";
import styles from "./studio.module.css";

export function EdgeWeightTable() {
  const { document } = useWorkspace();
  const dispatch = useWorkspaceDispatch();

  return (
    <div className={styles.weightList}>
      <h3 className={styles.weightListTitle}>Edge weights</h3>
      {document.topology.edges.map((edge, index) => (
        <div className={styles.weightRow} key={`${edge.u}-${edge.v}-${index}`}>
          <span className={styles.weightLabel}>{edgeLabel(edge.u, edge.v)}</span>
          <input
            className={styles.weightInput}
            type="number"
            min={0}
            max={999}
            value={edge.w}
            aria-label={`Weight of ${edgeLabel(edge.u, edge.v)}`}
            onChange={(event) => {
              const parsed = Number.parseFloat(event.target.value);
              if (!Number.isFinite(parsed)) return;
              dispatch({ type: "edge/setWeight", index, weight: parsed });
            }}
          />
          <button
            type="button"
            className={styles.removeButton}
            aria-label={`Remove ${edgeLabel(edge.u, edge.v)}`}
            onClick={() => dispatch({ type: "edge/remove", index })}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
