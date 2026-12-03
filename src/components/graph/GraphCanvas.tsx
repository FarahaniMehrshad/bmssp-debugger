import { useMemo } from "react";
import type { TraceStep } from "../../core/trace/types";
import { useCurrentStep } from "../../hooks/useCurrentStep";
import { useGraphInteraction } from "../../hooks/useGraphInteraction";
import { useSession, useWorkspace } from "../../hooks/useAppState";
import { buildEdgeViews, buildVertexViews } from "../../view/graphView";
import { computeHighlights } from "../../view/highlights";
import { Panel, PanelHeader, PanelTitle } from "../ui/Panel";
import { ArrowMarkers } from "./ArrowMarkers";
import { EdgeShape } from "./EdgeShape";
import { GraphLegend } from "./GraphLegend";
import { VertexShape } from "./VertexShape";
import { ZoomControls } from "./ZoomControls";
import styles from "./graph.module.css";

const VIEWBOX = "0 0 1000 700";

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
  const interaction = useGraphInteraction();

  const step = replay ? replay.step : current.step;
  const debugging =
    replay !== undefined || session.screen === "debugger" || session.screen === "dijkstra";
  const highlights = useMemo(
    () => computeHighlights(debugging ? step : null),
    [debugging, step],
  );

  const edgeViews = useMemo(
    () => buildEdgeViews(workspace.document, highlights, debugging && step ? step.predecessors : null),
    [workspace.document, highlights, debugging, step],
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
        {!replay && <GraphLegend />}
      </PanelHeader>

      <div className={styles.stage}>
        <svg
          ref={interaction.svgRef}
          className={styles.svg}
          viewBox={VIEWBOX}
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
              <EdgeShape key={view.index} view={view} onSelect={interaction.onEdgeClick} />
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
