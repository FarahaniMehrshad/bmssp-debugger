import { useSessionDispatch } from "../../hooks/useAppState";
import styles from "./graph.module.css";

export function ZoomControls() {
  const dispatch = useSessionDispatch();
  return (
    <div className={styles.zoomControls}>
      <button
        type="button"
        className={styles.zoomButton}
        title="Zoom in"
        onClick={() => dispatch({ type: "viewport/zoom", factor: 1.3 })}
      >
        +
      </button>
      <button
        type="button"
        className={styles.zoomButton}
        title="Zoom out"
        onClick={() => dispatch({ type: "viewport/zoom", factor: 1 / 1.3 })}
      >
        −
      </button>
      <button
        type="button"
        className={styles.zoomButton}
        title="Reset view"
        onClick={() => dispatch({ type: "viewport/reset" })}
      >
        ⤢
      </button>
    </div>
  );
}
