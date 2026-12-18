import { palette } from "../../styles/palette";
import { pathMarkerId } from "../../view/graphView";

const MARKERS = [
  { id: "arrow-idle", fill: "#37445e", size: 5 },
  { id: "arrow-tree", fill: palette.frontier, size: 5 },
  { id: "arrow-forest", fill: palette.witness, size: 5 },
  { id: "arrow-active", fill: palette.active, size: 6 },
  // One per branch hue, for the shortest-path coloring.
  ...palette.pathColors.map((fill) => ({ id: pathMarkerId(fill), fill, size: 5 })),
] as const;

/** Arrowheads referenced by `marker-end` on each edge path. */
export function ArrowMarkers() {
  return (
    <defs>
      {MARKERS.map((marker) => (
        <marker
          key={marker.id}
          id={marker.id}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth={marker.size}
          markerHeight={marker.size}
          orient="auto-start-reverse"
        >
          <path d="M0,0 L10,5 L0,10 z" fill={marker.fill} />
        </marker>
      ))}
    </defs>
  );
}
