import { useSession, useSessionDispatch } from "../../hooks/useAppState";
import type { PathColoring } from "../../view/pathColors";
import ui from "../ui/ui.module.css";
import styles from "./graph.module.css";

const MODES: readonly { readonly value: PathColoring; readonly label: string; readonly title: string }[] = [
  { value: "off", label: "Off", title: "No shortest-path coloring" },
  { value: "full", label: "Full", title: "Color every shortest path from s, one hue per branch out of s" },
  {
    value: "completed",
    label: "As completed",
    title: "Color each path edge once its head vertex is complete; the rest show as dashed ghosts",
  },
];

/** Off · Full · As completed. One session setting, so side-by-side canvases stay in step. */
export function PathColoringControl() {
  const { pathColoring } = useSession();
  const dispatch = useSessionDispatch();

  return (
    <div className={styles.pathControl} role="radiogroup" aria-label="Shortest-path coloring">
      <span className={styles.pathControlLabel}>paths</span>
      {MODES.map((mode) => {
        const selected = mode.value === pathColoring;
        return (
          <button
            key={mode.value}
            type="button"
            role="radio"
            aria-checked={selected}
            title={mode.title}
            className={[ui.toggle, styles.pathToggle, selected ? ui.toggleActive : ""].join(" ")}
            onClick={() => dispatch({ type: "paths/mode", mode: mode.value })}
          >
            {mode.label}
          </button>
        );
      })}
    </div>
  );
}
