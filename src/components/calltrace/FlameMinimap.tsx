import { useMemo, useRef, type PointerEvent } from "react";
import { panWindow, type CallTimeline, type StepWindow } from "../../view/callTraceView";
import styles from "./calltrace.module.css";
import { useMeasuredWidth } from "./useMeasuredWidth";

const HEIGHT = 30;
const GUTTER = 46;
const RIGHT_PAD = 10;
const PAD_Y = 2;

interface FlameMinimapProps {
  readonly timeline: CallTimeline;
  readonly window: StepWindow;
  readonly onWindow: (next: StepWindow) => void;
}

/** The whole run in miniature, with the chart's window as a draggable rectangle. */
export function FlameMinimap({ timeline, window: win, onWindow }: FlameMinimapProps) {
  const [containerRef, width] = useMeasuredWidth<HTMLDivElement>(900);
  const grab = useRef<number | null>(null);

  const { calls, rowLabels, totalSteps } = timeline;
  const total = Math.max(1, totalSteps);
  const plotW = Math.max(40, width - GUTTER - RIGHT_PAD);
  const rowH = (HEIGHT - 2 * PAD_Y) / Math.max(1, rowLabels.length);
  const xOf = (step: number) => GUTTER + (step / total) * plotW;

  // Independent of the window, so panning only moves the rectangle.
  const overview = useMemo(
    () =>
      calls.map((call) => (
        <rect
          key={call.id}
          x={GUTTER + (call.firstStep / total) * plotW}
          y={PAD_Y + call.depth * rowH}
          width={Math.max(0.5, ((call.lastStep + 1 - call.firstStep) / total) * plotW)}
          height={Math.max(1, rowH - 0.5)}
          fill={call.color}
          fillOpacity={0.55}
        />
      )),
    [calls, total, plotW, rowH],
  );

  const stepAt = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return ((event.clientX - box.left - GUTTER) / plotW) * total;
  };

  const onPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const step = stepAt(event);
    const inside = step >= win.from && step <= win.to;
    if (inside) {
      grab.current = step - win.from;
      return;
    }
    // Centre the window on the point, then keep dragging from its middle.
    const half = (win.to - win.from) / 2;
    grab.current = half;
    onWindow(panWindow(win, step - half - win.from, total));
  };

  const onPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    if (grab.current === null) return;
    onWindow(panWindow(win, stepAt(event) - grab.current - win.from, total));
  };

  const release = () => {
    grab.current = null;
  };

  const zoomed = win.from > 0 || win.to < total;

  return (
    <div ref={containerRef} className={styles.minimap}>
      <svg
        width={width}
        height={HEIGHT}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={release}
        onPointerCancel={release}
        aria-label="Overview of the whole run"
      >
        <text className={styles.rowLabel} x={GUTTER - 8} y={HEIGHT / 2 + 4}>
          all
        </text>
        {overview}
        {zoomed && (
          <>
            <rect className={styles.minimapShade} x={GUTTER} y={0} width={Math.max(0, xOf(win.from) - GUTTER)} height={HEIGHT} />
            <rect
              className={styles.minimapShade}
              x={xOf(win.to)}
              y={0}
              width={Math.max(0, GUTTER + plotW - xOf(win.to))}
              height={HEIGHT}
            />
          </>
        )}
        <rect
          className={styles.minimapWindow}
          x={xOf(win.from)}
          y={0.5}
          width={Math.max(3, xOf(win.to) - xOf(win.from))}
          height={HEIGHT - 1}
        />
      </svg>
    </div>
  );
}
