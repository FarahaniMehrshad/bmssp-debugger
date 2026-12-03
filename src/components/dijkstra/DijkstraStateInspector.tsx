import type { ComponentType } from "react";
import { useSession } from "../../hooks/useAppState";
import { useDebuggerControls } from "../../hooks/useDebuggerControls";
import type { InspectorTab } from "../../state/sessionSlice";
import { Panel } from "../ui/Panel";
import { TabBar } from "../ui/TabBar";
import { HeapTab } from "../debugger/HeapTab";
import { VariablesTab } from "../debugger/VariablesTab";
import styles from "../debugger/debugger.module.css";

type DijkstraInspectorTab = Extract<InspectorTab, "variables" | "heap">;

const TABS = [
  { value: "variables", label: "Variables" },
  { value: "heap", label: "Heap H" },
] as const satisfies readonly { value: DijkstraInspectorTab; label: string }[];

const VIEWS: Record<DijkstraInspectorTab, ComponentType> = {
  variables: VariablesTab,
  heap: HeapTab,
};

/** Locals and the binary heap — the structures Dijkstra actually uses. */
export function DijkstraStateInspector() {
  const { inspectorTab } = useSession();
  const controls = useDebuggerControls();
  const tab: DijkstraInspectorTab =
    inspectorTab === "heap" || inspectorTab === "variables" ? inspectorTab : "variables";
  const View = VIEWS[tab];

  return (
    <Panel className={styles.statePanel}>
      <div className={styles.panelHead}>
        <TabBar
          bare
          options={TABS}
          value={tab}
          onChange={controls.setInspectorTab}
          label="Inspector"
        />
      </div>
      <div className={styles.inspectorBody}>
        <View />
      </div>
    </Panel>
  );
}