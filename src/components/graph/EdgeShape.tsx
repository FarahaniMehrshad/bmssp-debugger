import { memo } from "react";
import type { EdgeView } from "../../view/graphView";
import styles from "./graph.module.css";

interface EdgeShapeProps {
  readonly view: EdgeView;
  readonly onSelect: (index: number) => void;
}

/** One curved arc plus its weight chip. The wide transparent path is the hit area. */
export const EdgeShape = memo(function EdgeShape({ view, onSelect }: EdgeShapeProps) {
  return (
    <g className={styles.edgeGroup} onClick={() => onSelect(view.index)}>
      <path d={view.path} fill="none" stroke="transparent" strokeWidth={12} />
      <path
        className={[styles.edgePath, view.animated ? styles.edgeAnimated : ""].join(" ")}
        d={view.path}
        fill="none"
        stroke={view.stroke}
        strokeWidth={view.strokeWidth}
        markerEnd={view.marker}
      />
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
