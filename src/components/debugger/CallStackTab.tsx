import { useMemo } from "react";
import { useCurrentStep } from "../../hooks/useCurrentStep";
import { useDebuggerControls } from "../../hooks/useDebuggerControls";
import { useTrace } from "../../hooks/useAppState";
import { buildCallStackRows } from "../../view/callStackView";
import styles from "./debugger.module.css";

/** The whole call tree in execution order; click a frame to jump to its first step. */
export function CallStackTab() {
  const trace = useTrace();
  const { step } = useCurrentStep();
  const controls = useDebuggerControls();
  const rows = useMemo(() => buildCallStackRows(trace.frames, step), [trace.frames, step]);

  return (
    <div>
      {rows.map((row) => (
        <button
          type="button"
          key={row.frameId}
          className={[
            styles.frame,
            row.live ? styles.frameLive : "",
            row.current ? styles.frameCurrent : "",
          ].join(" ")}
          onClick={() => controls.gotoStep(row.jumpTo)}
        >
          <span className={styles.frameHead}>
            <span className={styles.frameTitle} style={{ color: row.color }}>
              {row.title}
            </span>
            <span className={styles.frameBadge}>{row.badge}</span>
          </span>
          <span className={styles.frameReturn}>{row.returns}</span>
        </button>
      ))}
    </div>
  );
}
