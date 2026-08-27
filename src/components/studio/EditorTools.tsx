import { useSession, useSessionDispatch } from "../../hooks/useAppState";
import { palette } from "../../styles/palette";
import type { EditorTool } from "../../state/sessionSlice";
import ui from "../ui/ui.module.css";
import styles from "./studio.module.css";

interface ToolSpec {
  readonly value: EditorTool;
  readonly label: string;
  readonly accent: string;
  readonly help: string;
}

const TOOLS: readonly ToolSpec[] = [
  {
    value: "move",
    label: "Move",
    accent: palette.frontier,
    help: "Drag any vertex to move it. Edits re-run the trace automatically.",
  },
  { value: "vertex", label: "+ Node", accent: palette.frontier, help: "Click empty canvas to add a vertex." },
  {
    value: "edge",
    label: "+ Edge",
    accent: palette.complete,
    help: "Click the tail vertex, then the head vertex. Weight defaults to the midpoint of the range.",
  },
  { value: "delete", label: "Delete", accent: palette.danger, help: "Click a vertex or an edge to remove it." },
  { value: "source", label: "Source", accent: palette.pivot, help: "Click a vertex to make it the source s." },
];

export function EditorTools() {
  const { tool } = useSession();
  const dispatch = useSessionDispatch();
  const active = TOOLS.find((spec) => spec.value === tool) ?? TOOLS[0];

  return (
    <>
      <div className={styles.toolRow} role="radiogroup" aria-label="Editor tool">
        {TOOLS.map((spec) => {
          const selected = spec.value === tool;
          return (
            <button
              key={spec.value}
              type="button"
              role="radio"
              aria-checked={selected}
              className={[ui.toggle, selected ? ui.toggleActive : ""].join(" ")}
              style={
                selected
                  ? { borderColor: `${spec.accent}66`, background: `${spec.accent}22` }
                  : undefined
              }
              onClick={() => dispatch({ type: "tool/set", tool: spec.value })}
            >
              {spec.label}
            </button>
          );
        })}
      </div>
      <p className={styles.toolHelp}>{active.help}</p>
    </>
  );
}
