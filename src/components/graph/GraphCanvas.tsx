import { useMemo, useState } from "react";
import { buildAdjacency } from "../../core/graph/adjacency";
import { shortestPathTree } from "../../core/graph/dijkstra";
import type { TraceStep } from "../../core/trace/types";
import { useCurrentStep } from "../../hooks/useCurrentStep";
import { useGraphInteraction } from "../../hooks/useGraphInteraction";
import { useDijkstraTrace, useSession, useWorkspace } from "../../hooks/useAppState";
import { buildEdgeViews, buildVertexViews, canvasViewBox } from "../../view/graphView";
import { computeHighlights } from "../../view/highlights";
import { branchColors, pathStyles, treeFromLabels } from "../../view/pathColors";
import { Panel, PanelHeader, PanelTitle } from "../ui/Panel";
import { ArrowMarkers } from "./ArrowMarkers";
import { EdgeChip, EdgeLine } from "./EdgeShape";
import { GraphLegend } from "./GraphLegend";
import { PathColoringControl } from "./PathColoringControl";
import { VertexShape } from "./VertexShape";
import { ZoomControls } from "./ZoomControls";
import styles from "./graph.module.css";

export interface GraphReplay {
  readonly step: TraceStep | null;
  readonly title: string;
  readonly accent: string;
}

interface GraphCanvasProps {
  /**
   * Paint this step instead of the debugger's current one — used by the
   * Compare panes. Pan and zoom still go through the shared session viewport,
   * so side-by-side canvases move together.
   */
  readonly replay?: GraphReplay;
}

/**
 * Renders the instance. Which vertices are painted how is decided entirely by
 * `view/graphView` from the current step, so this component holds no algorithm
 * knowledge and no pointer state.
 */
export function GraphCanvas({ replay }: GraphCanvasProps) {
  const workspace = useWorkspace();
  const session = useSession();
  const current = useCurrentStep();
  const dijkstraTrace = useDijkstraTrace();
  const interaction = useGraphInteraction();

  const step = replay ? replay.step : current.step;
  const debugging =
    replay !== undefined || session.screen === "debugger" || session.screen === "dijkstra";
  const highlights = useMemo(
    () => computeHighlights(debugging ? step : null),
    [debugging, step],
  );

  // The final tree, never a step's partial one, so an edge keeps its color
  // from the moment it appears. BMSSP ends with `shortestPathTree`'s tree;
  // heap Dijkstra keeps the first of two equal paths, so its own run's final
  // labels decide there.
  const { topology } = workspace.document;
  const dijkstraRun = debugging && step?.algorithm === "Dijkstra";
  const treeColors = useMemo(() => {
    if (session.pathColoring === "off") return null;
    const adjacency = buildAdjacency(topology);
    const final = dijkstraRun ? dijkstraTrace.steps.at(-1) : undefined;
    const tree = final
      ? treeFromLabels(topology, adjacency, final.predecessors, final.distances)
      : shortestPathTree(topology, adjacency);
    return branchColors(tree, topology.source);
  }, [topology, session.pathColoring, dijkstraRun, dijkstraTrace]);
  const paths = useMemo(
    () =>
      treeColors &&
      pathStyles(topology, treeColors, session.pathColoring, debugging ? highlights.complete : null),
    [topology, treeColors, session.pathColoring, debugging, highlights],
  );

  const edgeViews = useMemo(
    () => buildEdgeViews(workspace.document, highlights, debugging && step ? step.predecessors : null, paths),
    [workspace.document, highlights, debugging, step, paths],
  );

  const vertexViews = useMemo(
    () =>
      buildVertexViews(
        workspace.document,
        highlights,
        debugging && step ? step.distances : null,
        session.pendingEdgeFrom,
      ),
    [workspace.document, highlights, debugging, step, session.pendingEdgeFrom],
  );

  // Widen the frame for a graph that needs more room, but not mid-drag: the
  // pointer maps through the view box, so moving it would move the vertex.
  const fitted = useMemo(() => canvasViewBox(workspace.document), [workspace.document]);
  const [viewBox, setViewBox] = useState(fitted);
  if (!interaction.dragging && viewBox !== fitted) setViewBox(fitted);

  const { viewport } = session;
  const note = debugging ? (step?.note ?? "") : "";

  return (
    <Panel className={styles.canvasPanel}>
      <PanelHeader>
        {replay ? (
          <PanelTitle>
            <span style={{ color: replay.accent }}>{replay.title}</span>
          </PanelTitle>
        ) : (
          <PanelTitle>Graph</PanelTitle>
        )}
        <span className={styles.hint}>
          {debugging
            ? step
              ? `step ${step.index} · ${step.algorithm} line ${step.line}`
              : ""
            : "drag vertices to reposition"}
        </span>
        <div className={styles.headerTools}>
          {!replay && <GraphLegend />}
          <PathColoringControl />
        </div>
      </PanelHeader>

      <div className={styles.stage}>
        <svg
          ref={interaction.svgRef}
          className={styles.svg}
          viewBox={viewBox}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={`Directed graph with ${workspace.document.topology.order} vertices and ${workspace.document.topology.edges.length} edges`}
          onPointerDown={interaction.onPointerDown}
          onPointerMove={interaction.onPointerMove}
          onPointerUp={interaction.onPointerUp}
          onPointerLeave={interaction.onPointerUp}
          onClick={interaction.onCanvasClick}
        >
          <ArrowMarkers />
          <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
            {edgeViews.map((view) => (
              <EdgeLine key={view.index} view={view} onSelect={interaction.onEdgeClick} />
            ))}
            {edgeViews.map((view) => (
              <EdgeChip key={view.index} view={view} onSelect={interaction.onEdgeClick} />
            ))}
            {vertexViews.map((view) => (
              <VertexShape
                key={view.id}
                view={view}
                onPointerDown={interaction.onVertexPointerDown}
                onSelect={interaction.onVertexClick}
              />
            ))}
          </g>
        </svg>

        <ZoomControls />
        {note !== "" && <p className={styles.note}>{note}</p>}
      </div>
    </Panel>
  );
}
