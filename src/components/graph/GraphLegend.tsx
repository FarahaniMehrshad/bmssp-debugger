import { palette } from "../../styles/palette";
import styles from "./graph.module.css";

const ENTRIES = [
  { color: palette.complete, glyph: "●", label: "complete U" },
  { color: palette.pivot, glyph: "●", label: "pivot P" },
  { color: palette.witness, glyph: "●", label: "W" },
  { color: palette.frontier, glyph: "●", label: "frontier S" },
  { color: "#5b6880", glyph: "○", label: "in D" },
] as const;

export function GraphLegend() {
  return (
    <div className={styles.legend}>
      {ENTRIES.map((entry) => (
        <span key={entry.label} style={{ color: entry.color }}>
          {entry.glyph} {entry.label}
        </span>
      ))}
    </div>
  );
}
