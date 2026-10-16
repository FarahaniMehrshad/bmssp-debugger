import { useEffect, useRef } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";
import { palette } from "../../styles/palette";
import { compact, type ChartData } from "../../view/benchmarkView";
import styles from "./benchmark.module.css";

export interface ChartMarker {
  readonly n: number;
  readonly label: string;
  /** Projected markers are dashed: they mark an extrapolation, not data. */
  readonly projected: boolean;
}

interface UPlotChartProps {
  readonly data: ChartData;
  readonly title: string;
  readonly yFormat: (value: number) => string;
  /** Log y for magnitudes spanning decades; linear for ratios near 1. */
  readonly logY: boolean;
  /** Draw a hairline at y = 1 (parity). */
  readonly parity?: boolean;
  readonly marker?: ChartMarker | null;
  readonly height?: number;
}

const FONT = '10px "JetBrains Mono", ui-monospace, monospace';
const LABEL_FONT = '11px "IBM Plex Sans", system-ui, sans-serif';
const TEXT = "#c9d5ec";
const SURFACE = "#0f1a2e";
const END_LABEL_ROOM = 104;

/**
 * A thin React shell over uPlot. The plot is rebuilt only when the series
 * shape changes; new points stream in through `setData`, and overlays (parity
 * line, crossover marker, direct end labels) are drawn in a `draw` hook from
 * the latest props.
 */
export function UPlotChart({ data, title, yFormat, logY, parity = false, marker = null, height = 230 }: UPlotChartProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);
  const latest = useRef({ data, marker, parity, yFormat });
  latest.current = { data, marker, parity, yFormat };

  const shape = `${logY}|${data.series.map((s) => `${s.id}:${s.fitted ? 1 : 0}`).join(",")}`;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const options: uPlot.Options = {
      width: Math.max(200, host.clientWidth),
      height,
      // Room on the right for the direct end labels.
      padding: [12, END_LABEL_ROOM, 0, 0],
      scales: {
        x: { distr: 3, log: 10 },
        y: logY
          ? { distr: 3, log: 10 }
          : { range: (_u, min, max) => [Math.min(0.8, min * 0.95), Math.max(1.2, max * 1.05)] },
      },
      axes: [
        {
          stroke: palette.chartAxis,
          font: FONT,
          grid: { stroke: palette.chartGrid, width: 1 },
          ticks: { stroke: palette.chartGrid, width: 1 },
          // uPlot passes null for minor log ticks it leaves unlabelled.
          values: (_u, splits) => splits.map((v) => (v == null ? "" : compact(v))),
        },
        {
          stroke: palette.chartAxis,
          font: FONT,
          size: 58,
          grid: { stroke: palette.chartGrid, width: 1 },
          ticks: { stroke: palette.chartGrid, width: 1 },
          values: (_u, splits) => splits.map((v) => (v == null ? "" : latest.current.yFormat(v))),
        },
      ],
      series: [
        { label: "n", value: (_u, v) => (v == null ? "—" : compact(v)) },
        ...latest.current.data.series.map<uPlot.Series>((s) => ({
          label: s.label,
          stroke: s.color,
          width: s.fitted ? 1.5 : 2,
          dash: s.fitted ? [6, 5] : undefined,
          spanGaps: true,
          points: s.fitted ? { show: false } : { show: true, size: 8, fill: s.color, stroke: SURFACE, width: 2 },
          value: (_u, v) => (v == null ? "—" : latest.current.yFormat(v)),
        })),
      ],
      legend: { show: true, live: true },
      cursor: { drag: { x: false, y: false }, points: { size: 10 } },
      hooks: { draw: [(u) => drawOverlays(u, latest.current)] },
    };
    const plot = new uPlot(options, toAligned(latest.current.data), host);
    plotRef.current = plot;

    const observer = new ResizeObserver(() => plot.setSize({ width: Math.max(200, host.clientWidth), height }));
    observer.observe(host);
    return () => {
      observer.disconnect();
      plot.destroy();
      plotRef.current = null;
    };
  }, [shape, logY, height]);

  useEffect(() => {
    plotRef.current?.setData(toAligned(data));
  }, [data, marker, parity]);

  return (
    <figure className={styles.chart}>
      <figcaption className={styles.chartTitle}>{title}</figcaption>
      <div ref={hostRef} className={styles.chartHost} />
    </figure>
  );
}

function toAligned(data: ChartData): uPlot.AlignedData {
  return [data.xs.slice(), ...data.series.map((s) => s.values.slice())] as uPlot.AlignedData;
}

interface OverlayProps {
  readonly data: ChartData;
  readonly marker: ChartMarker | null;
  readonly parity: boolean;
}

function drawOverlays(u: uPlot, { data, marker, parity }: OverlayProps): void {
  const { ctx } = u;
  const { left, top, width, height } = u.bbox;
  const ratio = devicePixelRatio || 1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();

  if (parity) {
    const y = u.valToPos(1, "y", true);
    ctx.strokeStyle = palette.chartReference;
    ctx.lineWidth = ratio;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(left + width, y);
    ctx.stroke();
    ctx.fillStyle = palette.chartAxis;
    ctx.font = scaled(FONT, ratio);
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText("parity 1×", left + 6 * ratio, y - 3 * ratio);
  }

  if (marker) {
    const x = u.valToPos(marker.n, "x", true);
    if (x >= left && x <= left + width) {
      ctx.strokeStyle = TEXT;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = ratio;
      ctx.setLineDash(marker.projected ? [5 * ratio, 4 * ratio] : []);
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, top + height);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.fillStyle = TEXT;
      ctx.font = scaled(LABEL_FONT, ratio);
      const flip = x > left + width * 0.7;
      ctx.textAlign = flip ? "right" : "left";
      ctx.textBaseline = "top";
      ctx.fillText(marker.label, x + (flip ? -6 : 6) * ratio, top + 6 * ratio);
    }
  }

  ctx.restore();
  drawEndLabels(u, data, ratio);
}

/**
 * Direct labels just past each measured line's last point, in the padding
 * reserved on the right. When labels would collide they are pushed apart and
 * tied back to their point with a hairline leader, rather than stacked loose.
 */
function drawEndLabels(u: uPlot, data: ChartData, ratio: number): void {
  const { ctx } = u;
  const labels: { text: string; color: string; x: number; y: number; ly: number }[] = [];
  data.series.forEach((s) => {
    if (s.fitted || !s.short) return;
    for (let i = s.values.length - 1; i >= 0; i--) {
      const v = s.values[i];
      if (v == null) continue;
      const x = u.valToPos(data.xs[i], "x", true);
      const y = u.valToPos(v, "y", true);
      labels.push({ text: s.short, color: s.color, x, y, ly: y });
      return;
    }
  });
  labels.sort((a, b) => a.y - b.y);
  const gap = 15 * ratio;
  for (let i = 1; i < labels.length; i++) labels[i].ly = Math.max(labels[i].ly, labels[i - 1].ly + gap);

  ctx.font = scaled(LABEL_FONT, ratio);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const label of labels) {
    const keyStart = label.x + 14 * ratio;
    const keyEnd = keyStart + 12 * ratio;
    if (Math.abs(label.ly - label.y) > ratio) {
      ctx.strokeStyle = palette.chartAxis;
      ctx.lineWidth = ratio;
      ctx.beginPath();
      ctx.moveTo(label.x + 6 * ratio, label.y);
      ctx.lineTo(keyStart - 2 * ratio, label.ly);
      ctx.stroke();
    }
    ctx.strokeStyle = label.color;
    ctx.lineWidth = 2 * ratio;
    ctx.beginPath();
    ctx.moveTo(keyStart, label.ly);
    ctx.lineTo(keyEnd, label.ly);
    ctx.stroke();
    ctx.fillStyle = TEXT;
    ctx.fillText(label.text, keyEnd + 5 * ratio, label.ly);
  }
}

function scaled(font: string, ratio: number): string {
  return font.replace(/(\d+)px/, (_m, px: string) => `${Math.round(Number(px) * ratio)}px`);
}
