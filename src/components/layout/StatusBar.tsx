import { resolveTopLevel } from "../../core/algorithm/ExecutionContext";
import { useTrace, useWorkspace } from "../../hooks/useAppState";
import styles from "./layout.module.css";

/** Instance size, parameters, trace length and the Dijkstra cross-check. */
export function StatusBar() {
  const { document, algorithm } = useWorkspace();
  const trace = useTrace();

  const verdict = trace.truncated
    ? { text: "trace truncated", className: styles.verdictNeutral }
    : trace.correct
      ? { text: "matches Dijkstra ✓", className: styles.verdictOk }
      : { text: "mismatch ✗", className: styles.verdictBad };

  const stats = [
    { label: "n", value: document.topology.order },
    { label: "m", value: document.topology.edges.length },
    { label: "k", value: algorithm.k },
    { label: "t", value: algorithm.t },
    { label: "L", value: resolveTopLevel(document.topology.order, algorithm) },
    { label: "steps", value: trace.steps.length },
  ];

  return (
    <div className={styles.stats}>
      {stats.map((stat) => (
        <span key={stat.label}>
          {stat.label} <span className={styles.statValue}>{stat.value}</span>
        </span>
      ))}
      <span className={[styles.verdict, verdict.className].join(" ")}>{verdict.text}</span>
    </div>
  );
}
