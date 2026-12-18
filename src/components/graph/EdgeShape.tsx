import { memo } from "react";
import type { EdgeView } from "../../view/graphView";
import styles from "./graph.module.css";

interface EdgeShapeProps {
  readonly view: EdgeView;
  readonly onSelect: (index: number) => void;
}

/**
 * One curved arc. The wide transparent path is the hit area. Its weight chip
 * is a separate `EdgeChip`, drawn after every line, so no other edge can run
 * over a weight.
 */
export const EdgeLine = memo(function EdgeLine({ view, onSelect }: EdgeShapeProps) {
  return (
    <g className={styles.edgeGroup} onClick={() => onSelect(view.index)}>
      <path d={view.path} fill="none" stroke="transparent" strokeWidth={12} />
      <path
        className={[styles.edgePath, view.animated ? styles.edgeAnimated : ""].join(" ")}
        d={view.path}
        fill="none"
        stroke={view.stroke}
        strokeWidth={view.strokeWidth}
        strokeDasharray={view.dash || undefined}
        opacity={view.opacity}
        markerEnd={view.marker}
      />
    </g>
  );
});

/** The weight chip of one edge, at the spot the layout keeps clear for it. */
export const EdgeChip = memo(function EdgeChip({ view, onSelect }: EdgeShapeProps) {
  return (
    <g className={styles.edgeGroup} onClick={() => onSelect(view.index)}>
      <rect
        x={view.chipX}
        y={view.chipY}
        width={view.chipWidth}
        height={14}
        rx={4}
        fill={view.chipFill}
        stroke={view.chipStroke}
      />
      <text
        className={styles.edgeLabel}
        x={view.labelX}
        y={view.labelY}
        textAnchor="middle"
        fill={view.labelFill}
      >
        {view.weight}
      </text>
    </g>
  );
});
