import type { ComponentType } from "react";
import { useSession } from "../../hooks/useAppState";
import { useDebuggerControls } from "../../hooks/useDebuggerControls";
import type { InspectorTab } from "../../state/sessionSlice";
import { Panel } from "../ui/Panel";
import { TabBar } from "../ui/TabBar";
import { CallStackTab } from "./CallStackTab";
import { HeapTab } from "./HeapTab";
import { QueueTab } from "./QueueTab";
import { VariablesTab } from "./VariablesTab";
import styles from "./debugger.module.css";

const TABS = [
  { value: "variables", label: "Variables" },
  { value: "queue", label: "Structure D" },
  { value: "heap", label: "Heap H" },
  { value: "stack", label: "Call stack" },
] as const satisfies readonly { value: InspectorTab; label: string }[];

const VIEWS: Record<InspectorTab, ComponentType> = {
  variables: VariablesTab,
  queue: QueueTab,
  heap: HeapTab,
  stack: CallStackTab,
};

export function StateInspector() {
  const { inspectorTab } = useSession();
  const controls = useDebuggerControls();
  const View = VIEWS[inspectorTab];

  return (
    <Panel className={styles.statePanel}>
      <div className={styles.panelHead}>
        <TabBar
          bare
          options={TABS}
          value={inspectorTab}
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
