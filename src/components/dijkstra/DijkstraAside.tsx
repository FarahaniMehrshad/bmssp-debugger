import { DijkstraCodeViewer } from "./DijkstraCodeViewer";
import { DijkstraStateInspector } from "./DijkstraStateInspector";
import styles from "../debugger/debugger.module.css";

export function DijkstraAside() {
  return (
    <aside className={styles.aside}>
      <DijkstraCodeViewer />
      <DijkstraStateInspector />
    </aside>
  );
}