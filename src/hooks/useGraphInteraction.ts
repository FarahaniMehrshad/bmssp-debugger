import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from "react";
import type { Point, VertexId } from "../core/graph/types";
import { defaultEdgeWeight } from "../state/workspaceSlice";
import {
  useSession,
  useSessionDispatch,
  useWorkspace,
  useWorkspaceDispatch,
} from "./useAppState";

export interface GraphInteraction {
  readonly svgRef: RefObject<SVGSVGElement | null>;
  /** A vertex is being dragged: the canvas holds its view box still meanwhile. */
  readonly dragging: boolean;
  readonly onPointerMove: (event: ReactPointerEvent<SVGSVGElement>) => void;
  readonly onPointerDown: (event: ReactPointerEvent<SVGSVGElement>) => void;
  readonly onPointerUp: () => void;
  readonly onCanvasClick: (event: ReactMouseEvent<SVGSVGElement>) => void;
  readonly onVertexPointerDown: (event: ReactPointerEvent<SVGGElement>, id: VertexId) => void;
  readonly onVertexClick: (event: ReactMouseEvent<SVGGElement>, id: VertexId) => void;
  readonly onEdgeClick: (index: number) => void;
}

interface PanOrigin {
  readonly pointerX: number;
  readonly pointerY: number;
  readonly viewportX: number;
  readonly viewportY: number;
}

/**
 * All canvas gestures in one place: panning, zooming, dragging vertices, and
 * the click semantics of each editor tool. Components stay declarative — they
 * receive handlers and render, they do not track pointer state.
 */
export function useGraphInteraction(): GraphInteraction {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef<VertexId | null>(null);
  const [dragging, setDragging] = useState(false);
  const panRef = useRef<PanOrigin | null>(null);

  const workspace = useWorkspace();
  const dispatchWorkspace = useWorkspaceDispatch();
  const session = useSession();
  const dispatchSession = useSessionDispatch();

  const editable = session.screen === "studio";

  /** Client coordinates -> SVG user coordinates. */
  const toSvg = useCallback((clientX: number, clientY: number): Point => {
    const svg = svgRef.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return { x: 0, y: 0 };
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    const local = point.matrixTransform(matrix.inverse());
    return { x: local.x, y: local.y };
  }, []);

  /** SVG user coordinates -> graph coordinates, undoing the viewport transform. */
  const toGraph = useCallback(
    (clientX: number, clientY: number): Point => {
      const local = toSvg(clientX, clientY);
      const { scale, x, y } = session.viewport;
      return { x: (local.x - x) / scale, y: (local.y - y) / scale };
    },
    [toSvg, session.viewport],
  );

  // Wheel is registered natively so that `preventDefault` is honoured; React's
  // synthetic wheel listener is passive and cannot block page scrolling.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const local = toSvg(event.clientX, event.clientY);
      dispatchSession({
        type: "viewport/zoom",
        factor: event.deltaY < 0 ? 1.12 : 1 / 1.12,
        cx: local.x,
        cy: local.y,
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [toSvg, dispatchSession]);

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (draggingRef.current !== null) return;
      const local = toSvg(event.clientX, event.clientY);
      panRef.current = {
        pointerX: local.x,
        pointerY: local.y,
        viewportX: session.viewport.x,
        viewportY: session.viewport.y,
      };
    },
    [toSvg, session.viewport],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      const dragging = draggingRef.current;
      if (dragging !== null) {
        dispatchWorkspace({
          type: "vertex/move",
          id: dragging,
          to: toGraph(event.clientX, event.clientY),
        });
        return;
      }
      const pan = panRef.current;
      if (!pan) return;
      const local = toSvg(event.clientX, event.clientY);
      dispatchSession({
        type: "viewport/pan",
        x: pan.viewportX + (local.x - pan.pointerX),
        y: pan.viewportY + (local.y - pan.pointerY),
      });
    },
    [toGraph, toSvg, dispatchWorkspace, dispatchSession],
  );

  const onPointerUp = useCallback(() => {
    if (draggingRef.current !== null) setDragging(false);
    draggingRef.current = null;
    panRef.current = null;
  }, []);

  const onVertexPointerDown = useCallback(
    (event: ReactPointerEvent<SVGGElement>, id: VertexId) => {
      if (!editable || session.tool !== "move") return;
      event.stopPropagation();
      panRef.current = null;
      draggingRef.current = id;
      setDragging(true);
    },
    [editable, session.tool],
  );

  const onCanvasClick = useCallback(
    (event: ReactMouseEvent<SVGSVGElement>) => {
      if (!editable || session.tool !== "vertex") return;
      dispatchWorkspace({ type: "vertex/add", at: toGraph(event.clientX, event.clientY) });
    },
    [editable, session.tool, dispatchWorkspace, toGraph],
  );

  const onVertexClick = useCallback(
    (event: ReactMouseEvent<SVGGElement>, id: VertexId) => {
      event.stopPropagation();
      if (!editable) return;

      switch (session.tool) {
        case "source":
          dispatchWorkspace({ type: "vertex/setSource", id });
          return;
        case "delete":
          dispatchWorkspace({ type: "vertex/remove", id });
          return;
        case "edge": {
          const from = session.pendingEdgeFrom;
          if (from === null) {
            dispatchSession({ type: "edge/pendingFrom", id });
            return;
          }
          if (from !== id) {
            dispatchWorkspace({
              type: "edge/add",
              u: from,
              v: id,
              weight: defaultEdgeWeight(workspace.generation),
            });
          }
          dispatchSession({ type: "edge/pendingFrom", id: null });
          return;
        }
        default:
          return;
      }
    },
    [editable, session.tool, session.pendingEdgeFrom, workspace.generation, dispatchWorkspace, dispatchSession],
  );

  const onEdgeClick = useCallback(
    (index: number) => {
      if (!editable || session.tool !== "delete") return;
      dispatchWorkspace({ type: "edge/remove", index });
    },
    [editable, session.tool, dispatchWorkspace],
  );

  return {
    svgRef,
    dragging,
    onPointerMove,
    onPointerDown,
    onPointerUp,
    onCanvasClick,
    onVertexPointerDown,
    onVertexClick,
    onEdgeClick,
  };
}
