import { CodeViewer } from "./CodeViewer";
import { StateInspector } from "./StateInspector";
import styles from "./debugger.module.css";

export function DebuggerAside() {
  return (
    <aside className={styles.aside}>
      <CodeViewer />
      <StateInspector />
    </aside>
  );
}
