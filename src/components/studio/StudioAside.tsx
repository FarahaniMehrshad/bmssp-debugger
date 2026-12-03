import { useSessionDispatch } from "../../hooks/useAppState";
import { Panel } from "../ui/Panel";
import ui from "../ui/ui.module.css";
import { EdgeWeightTable } from "./EdgeWeightTable";
import { EditorTools } from "./EditorTools";
import { GeneratorForm } from "./GeneratorForm";
import { GraphFilePanel } from "./GraphFilePanel";
import styles from "./studio.module.css";

/** The graph studio side: generate an instance, then edit it by hand. */
export function StudioAside() {
  const dispatch = useSessionDispatch();

  return (
    <aside className={styles.aside}>
      <GeneratorForm />
      <GraphFilePanel />

      <Panel className={styles.editPanel}>
        <div className={styles.editorHead}>
          <h2 className={styles.cardTitle}>Edit</h2>
          <EditorTools />
        </div>

        <EdgeWeightTable />

        <div className={styles.runFooter}>
          <button
            type="button"
            className={[ui.action, ui.actionRun, styles.runButton].join(" ")}
            onClick={() => dispatch({ type: "screen/set", screen: "debugger" })}
          >
            Open debugger
          </button>
          <button
            type="button"
            className={[ui.action, styles.runButton].join(" ")}
            onClick={() => dispatch({ type: "screen/set", screen: "dijkstra" })}
          >
            Open Dijkstra trace
          </button>
        </div>
      </Panel>
    </aside>
  );
}
