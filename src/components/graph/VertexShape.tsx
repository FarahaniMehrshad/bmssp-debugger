import { memo, type MouseEvent, type PointerEvent } from "react";
import type { VertexId } from "../../core/graph/types";
import { VERTEX_RADIUS, type VertexView } from "../../view/graphView";
import styles from "./graph.module.css";

interface VertexShapeProps {
  readonly view: VertexView;
  readonly onPointerDown: (event: PointerEvent<SVGGElement>, id: VertexId) => void;
  readonly onSelect: (event: MouseEvent<SVGGElement>, id: VertexId) => void;
}

export const VertexShape = memo(function VertexShape({
  view,
  onPointerDown,
  onSelect,
}: VertexShapeProps) {
  return (
    <g
      className={styles.vertexGroup}
      transform={`translate(${view.x.toFixed(1)} ${view.y.toFixed(1)})`}
      onPointerDown={(event) => onPointerDown(event, view.id)}
      onClick={(event) => onSelect(event, view.id)}
    >
      <circle
        className={view.pulsing ? styles.ringPulse : undefined}
        r={view.haloRadius}
        fill="none"
        stroke={view.ringColor}
        strokeWidth={2}
      />
      <circle r={VERTEX_RADIUS} fill={view.fill} stroke={view.stroke} strokeWidth={view.strokeWidth} />
      <text className={styles.vertexLabel} y={-1} textAnchor="middle" fill={view.labelFill}>
        {view.label}
      </text>
      {view.distance !== "" && (
        <>
          <rect
            x={view.distanceX}
            y={23}
            width={view.distanceWidth}
            height={15}
            rx={7.5}
            fill={view.distanceFill}
            stroke={view.distanceStroke}
          />
          <text
            className={styles.vertexDistance}
            y={34}
            textAnchor="middle"
            fill={view.distanceLabelFill}
          >
            {view.distance}
          </text>
        </>
      )}
    </g>
  );
});
