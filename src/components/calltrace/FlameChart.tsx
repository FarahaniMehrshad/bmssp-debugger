import { useEffect, useMemo, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { palette } from "../../styles/palette";
import {
  ancestorsOf,
  fitLabel,
  fullWindow,
  neighbourCall,
  niceTicks,
  panWindow,
  revealInWindow,
  windowAround,
  zoomWindow,
  type CallDirection,
  type CallTimeline,
  type StepWindow,
  type TraceCall,
} from "../../view/callTraceView";
import styles from "./calltrace.module.css";
import { useMeasuredWidth } from "./useMeasuredWidth";

const GUTTER = 46;
const RIGHT_PAD = 10;
const AXIS_H = 22;
const ROW_H = 22;
const BAR_H = 18;
const MIN_BAR_PX = 0.75;
const DRAG_THRESHOLD = 3;
const TICK_SPACING_PX = 90;

/** How a track mark is drawn: a plain tick, or ▲ / ▼ (or both) to flag something. */
export type TrackMarkKind = "plain" | "up" | "down" | "both";

export interface TrackMark {
  readonly step: number;
  readonly kind: TrackMarkKind;
  /** Tooltip. */
  readonly title: string;
}

/** An extra row under the bars with marks at single steps, e.g. where vertices were settled. */
export interface TimelineTrack {
  readonly label: string;
  readonly marks: readonly TrackMark[];
}

export const TRACK_COLORS = {
  plain: "#3fd0c9",
  up: "#ff8a4c",
  down: "#c58cff",
} as const;

interface FlameChartProps {
  readonly timeline: CallTimeline;
  readonly window: StepWindow;
  readonly onWindow: (next: StepWindow) => void;
  readonly selectedId: number;
  readonly onSelect: (id: number) => void;
  readonly onOpen: () => void;
  /** The debugger's current step, drawn as a thin cursor. */
  readonly cursorStep: number;
  readonly track?: TimelineTrack;
  /** A track mark was clicked. */
  readonly onSelectStep?: (step: number) => void;
}

const KEY_DIRECTIONS: Record<string, CallDirection> = {
  ArrowUp: "parent",
  ArrowDown: "child",
  ArrowLeft: "prev",
  ArrowRight: "next",
};

/**
 * Calls over time: x is the step index, y the call depth, so a bar's width
 * is the work done inside it and its children sit directly beneath it.
 */
export function FlameChart({
  timeline,
  window: win,
  onWindow,
  selectedId,
  onSelect,
  onOpen,
  cursorStep,
  track,
  onSelectStep,
}: FlameChartProps) {
  const [containerRef, width] = useMeasuredWidth<HTMLDivElement>(900);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const drag = useRef<{ x: number; win: StepWindow; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  const { calls, rowLabels, totalSteps } = timeline;
  const plotW = Math.max(40, width - GUTTER - RIGHT_PAD);
  const span = Math.max(1e-9, win.to - win.from);
  const xOf = (step: number) => GUTTER + ((step - win.from) / span) * plotW;
  const trackY = AXIS_H + rowLabels.length * ROW_H;
  const height = trackY + (track ? ROW_H : 0) + 4;

  const highlighted = useMemo(
    () => new Set(ancestorsOf(timeline, selectedId)),
    [timeline, selectedId],
  );

  // Wheel zooms about the cursor; horizontal wheel or shift-wheel pans. It is
  // registered by hand because React's wheel listener is passive, and the
  // page must not scroll underneath.
  const live = useRef({ win, onWindow, plotW, totalSteps });
  live.current = { win, onWindow, plotW, totalSteps };
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const { win: w, onWindow: set, plotW: pw, totalSteps: total } = live.current;
      const stepsPerPx = (w.to - w.from) / pw;
      const horizontal = event.shiftKey ? event.deltaY : event.deltaX;
      if (Math.abs(horizontal) > Math.abs(event.deltaY) || event.shiftKey) {
        set(panWindow(w, horizontal * stepsPerPx, total));
        return;
      }
      const box = svg.getBoundingClientRect();
      const anchor = w.from + (event.clientX - box.left - GUTTER) * stepsPerPx;
      set(zoomWindow(w, Math.exp(event.deltaY * 0.0015), anchor, total));
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  const callFromEvent = (event: MouseEvent | PointerEvent): number | null => {
    const target = (event.target as Element).closest("[data-call]");
    const id = target ? Number(target.getAttribute("data-call")) : NaN;
    return Number.isFinite(id) ? id : null;
  };

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    drag.current = { x: event.clientX, win, moved: false };
    suppressClick.current = false;
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const state = drag.current;
    if (!state) return;
    const dx = event.clientX - state.x;
    if (!state.moved && Math.abs(dx) < DRAG_THRESHOLD) return;
    if (!state.moved) {
      state.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    const stepsPerPx = (state.win.to - state.win.from) / plotW;
    onWindow(panWindow(state.win, -dx * stepsPerPx, totalSteps));
  };

  const onPointerUp = () => {
    suppressClick.current = drag.current?.moved ?? false;
    drag.current = null;
  };

  const onClick = (event: MouseEvent<SVGSVGElement>) => {
    if (suppressClick.current) return;
    const mark = (event.target as Element).closest("[data-step]");
    if (mark) {
      onSelectStep?.(Number(mark.getAttribute("data-step")));
      return;
    }
    const id = callFromEvent(event);
    if (id !== null) onSelect(id);
  };

  const onDoubleClick = (event: MouseEvent<SVGSVGElement>) => {
    const call = calls[callFromEvent(event) ?? -1];
    if (call) onWindow(windowAround(call.firstStep, call.lastStep, totalSteps));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const direction = KEY_DIRECTIONS[event.key];
    if (direction) {
      event.preventDefault();
      const next = neighbourCall(timeline, selectedId, direction);
      const call = calls[next];
      if (!call) return;
      onSelect(next);
      onWindow(revealInWindow(win, call.firstStep, call.lastStep, totalSteps));
      return;
    }
    const center = (win.from + win.to) / 2;
    if (event.key === "Enter") onOpen();
    else if (event.key === "0") onWindow(fullWindow(totalSteps));
    else if (event.key === "+" || event.key === "=") onWindow(zoomWindow(win, 0.7, center, totalSteps));
    else if (event.key === "-") onWindow(zoomWindow(win, 1 / 0.7, center, totalSteps));
    else return;
    event.preventDefault();
  };

  const ticks = niceTicks(win.from, win.to, Math.max(2, Math.floor(plotW / TICK_SPACING_PX)));

  const bars = [];
  for (const call of calls) {
    if (call.lastStep + 1 <= win.from || call.firstStep >= win.to) continue;
    const x1 = Math.max(GUTTER, xOf(call.firstStep));
    const x2 = Math.min(GUTTER + plotW, xOf(call.lastStep + 1));
    const w = x2 - x1;
    if (w < MIN_BAR_PX && call.id !== selectedId) continue;
    bars.push(
      <Bar
        key={call.id}
        call={call}
        x={x1}
        y={AXIS_H + call.depth * ROW_H + (ROW_H - BAR_H) / 2}
        width={Math.max(w, MIN_BAR_PX)}
        selected={call.id === selectedId}
        ancestor={highlighted.has(call.id)}
      />,
    );
  }

  const cursorX = xOf(cursorStep + 0.5);

  return (
    <div
      ref={containerRef}
      className={styles.flame}
      tabIndex={0}
      role="tree"
      aria-label="Call flame chart"
      onKeyDown={onKeyDown}
    >
      <svg
        ref={svgRef}
        className={styles.flameSvg}
        width={width}
        height={height}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
      >
        <defs>
          <clipPath id="flame-plot">
            <rect x={GUTTER} y={0} width={plotW} height={height} />
          </clipPath>
        </defs>

        {rowLabels.map((label, row) => (
          <g key={label + row}>
            <rect
              className={row % 2 === 0 ? styles.rowEven : styles.rowOdd}
              x={GUTTER}
              y={AXIS_H + row * ROW_H}
              width={plotW}
              height={ROW_H}
            />
            <text className={styles.rowLabel} x={GUTTER - 8} y={AXIS_H + row * ROW_H + ROW_H / 2 + 4}>
              {label}
            </text>
          </g>
        ))}

        <g className={styles.axis}>
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={xOf(tick)} x2={xOf(tick)} y1={AXIS_H - 5} y2={height} />
              <text x={xOf(tick) + 3} y={AXIS_H - 8}>
                {tick}
              </text>
            </g>
          ))}
          <text className={styles.axisCaption} x={GUTTER - 8} y={AXIS_H - 8}>
            step
          </text>
        </g>

        <g clipPath="url(#flame-plot)">{bars}</g>

        {track && (
          <g>
            <rect className={styles.trackRow} x={GUTTER} y={trackY} width={plotW} height={ROW_H} />
            <text className={styles.rowLabel} x={GUTTER - 8} y={trackY + ROW_H / 2 + 4}>
              {track.label}
            </text>
            <g clipPath="url(#flame-plot)">
              {track.marks.map((mark) =>
                mark.step + 1 <= win.from || mark.step >= win.to ? null : (
                  <Mark key={mark.step} mark={mark} x={xOf(mark.step + 0.5)} y={trackY} />
                ),
              )}
            </g>
          </g>
        )}

        {cursorX >= GUTTER && cursorX <= GUTTER + plotW && (
          <line className={styles.cursor} x1={cursorX} x2={cursorX} y1={AXIS_H - 4} y2={height} />
        )}
      </svg>
    </div>
  );
}

/** One track mark: ▲ in the upper half, ▼ in the lower half, or a faint tick. */
function Mark({ mark, x, y }: { readonly mark: TrackMark; readonly x: number; readonly y: number }) {
  const mid = y + ROW_H / 2;
  const up = mark.kind === "up" || mark.kind === "both";
  const down = mark.kind === "down" || mark.kind === "both";
  return (
    <g data-step={mark.step} className={styles.mark}>
      <title>{mark.title}</title>
      <rect x={x - 5} y={y + 1} width={10} height={ROW_H - 2} fill="transparent" />
      {mark.kind === "plain" ? (
        <line x1={x} x2={x} y1={mid - 5} y2={mid + 5} stroke={TRACK_COLORS.plain} strokeOpacity={0.55} />
      ) : (
        <>
          {up && <path d={`M ${x - 4.5} ${mid - 1} L ${x + 4.5} ${mid - 1} L ${x} ${mid - 8} Z`} fill={TRACK_COLORS.up} />}
          {down && <path d={`M ${x - 4.5} ${mid + 1} L ${x + 4.5} ${mid + 1} L ${x} ${mid + 8} Z`} fill={TRACK_COLORS.down} />}
        </>
      )}
    </g>
  );
}

interface BarProps {
  readonly call: TraceCall;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly selected: boolean;
  readonly ancestor: boolean;
}

function Bar({ call, x, y, width, selected, ancestor }: BarProps) {
  const label = fitLabel(`${call.callLabel} → ${call.returnLabel}`, call.shortLabel, width);
  const stroke = selected ? palette.focusRing : call.status === "truncated" ? palette.danger : call.color;
  return (
    <g data-call={call.id} className={styles.bar} role="treeitem" aria-selected={selected}>
      <title>
        {`${call.callLabel}\n→ ${call.returnLabel}\nsteps ${call.firstStep}–${call.lastStep} · ${call.status}`}
      </title>
      <rect
        x={x}
        y={y}
        width={width}
        height={BAR_H}
        rx={Math.min(3, width / 2)}
        fill={call.color}
        fillOpacity={selected ? 0.6 : ancestor ? 0.4 : 0.26}
        stroke={stroke}
        strokeOpacity={selected || ancestor ? 1 : 0.75}
        strokeWidth={selected ? 2 : ancestor ? 1.5 : 1}
        strokeDasharray={call.status === "partial" ? "4 3" : undefined}
      />
      {label !== "" && (
        <text className={selected ? styles.barLabelSelected : styles.barLabel} x={x + 4} y={y + BAR_H / 2 + 3.5}>
          {label}
        </text>
      )}
    </g>
  );
}
