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

/** Labels for the two sides of the parity line on a ratio chart. */
export interface ParityZones {
  readonly below: string;
  readonly above: string;
}

interface UPlotChartProps {
  readonly data: ChartData;
  readonly title: string;
  /** One plain sentence saying what is plotted and which direction is good. */
  readonly subtitle?: string;
  readonly yFormat: (value: number) => string;
  /** Log y for magnitudes spanning decades; linear for ratios near 1. */
  readonly logY: boolean;
  /** Draw the y = 1 line and label which side means what. */
  readonly zones?: ParityZones | null;
  readonly marker?: ChartMarker | null;
  readonly height?: number;
}

const FONT = '10px "JetBrains Mono", ui-monospace, monospace';
const LABEL_FONT = '11px "IBM Plex Sans", system-ui, sans-serif';
const TEXT = "#c9d5ec";
const MUTED = "#9aabca";
const SURFACE = "#0f1a2e";
const HALO = "rgba(15, 26, 46, 0.85)";
/** The "better" side of a ratio chart: a faint wash of the app's success teal. */
const BETTER_WASH = "rgba(63, 208, 201, 0.07)";
const END_LABEL_ROOM = 104;
const PLAIN_ROOM = 18;
/** Past this many sizes, label every other one so tick labels don't collide. */
const MAX_LABELLED_SIZES = 8;

/**
 * A thin React shell over uPlot. The plot is rebuilt only when the series
 * shape changes; new points stream in through `setData`, and overlays (parity
 * zones, crossover marker, direct end labels) are drawn in a `draw` hook from
 * the latest props.
 */
export function UPlotChart({
  data,
  title,
  subtitle,
  yFormat,
  logY,
  zones = null,
  marker = null,
  height = 230,
}: UPlotChartProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);
  const latest = useRef({ data, marker, zones, yFormat });
  latest.current = { data, marker, zones, yFormat };

  // Direct end labels only earn their space when two or more measured lines
  // need telling apart; with one, the title and legend already name it.
  const endLabels = data.series.filter((s) => !s.fitted).length >= 2;
  const shape = `${logY}|${endLabels}|${data.series.map((s) => `${s.id}:${s.fitted ? 1 : 0}`).join(",")}`;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const options: uPlot.Options = {
      width: Math.max(200, host.clientWidth),
      height,
      padding: [12, endLabels ? END_LABEL_ROOM : PLAIN_ROOM, 0, 0],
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
          // Ticks and gridlines sit at the sizes that were measured, not at
          // round powers of ten nobody ran.
          splits: () => measuredSizes(latest.current.data),
          // Log axes hide most labels by default; keep every measured size.
          filter: (_u, splits) => splits,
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
        // The x series stays out of the legend; hovering shows the size on the axis crosshair.
        { label: "size", value: (_u, v) => (v == null ? "" : `n = ${compact(v)}`) },
        ...latest.current.data.series.map<uPlot.Series>((s) => ({
          label: s.label,
          stroke: s.color,
          width: s.fitted ? 1.5 : 2,
          dash: s.fitted ? [6, 5] : undefined,
          spanGaps: true,
          points: s.fitted ? { show: false } : { show: true, size: 8, fill: s.color, stroke: SURFACE, width: 2 },
          // Blank until hovered, instead of a row of dashes.
          value: (_u, v) => (v == null ? "" : latest.current.yFormat(v)),
        })),
      ],
      legend: {
        show: true,
        live: true,
        markers: { dash: (u, i) => (u.series[i]?.dash ? "dashed" : "solid") },
      },
      cursor: { drag: { x: false, y: false }, points: { size: 10 } },
      hooks: { draw: [(u) => drawOverlays(u, latest.current, endLabels)] },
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
  }, [shape, logY, height, endLabels]);

  useEffect(() => {
    plotRef.current?.setData(toAligned(data));
  }, [data, marker, zones]);

  return (
    <figure className={styles.chart}>
      <figcaption>
        <span className={styles.chartTitle}>{title}</span>
        {subtitle && <span className={styles.chartSubtitle}>{subtitle}</span>}
      </figcaption>
      <div ref={hostRef} className={styles.chartHost} />
    </figure>
  );
}

function toAligned(data: ChartData): uPlot.AlignedData {
  return [data.xs.slice(), ...data.series.map((s) => s.values.slice())] as uPlot.AlignedData;
}

/** Sizes with at least one measured value; thinned to every other one when crowded. */
function measuredSizes(data: ChartData): number[] {
  const sizes = data.xs.filter((_, i) => data.series.some((s) => !s.fitted && s.values[i] != null));
  return sizes.length > MAX_LABELLED_SIZES ? sizes.filter((_, i) => i % 2 === 0) : sizes;
}

interface OverlayProps {
  readonly data: ChartData;
  readonly marker: ChartMarker | null;
  readonly zones: ParityZones | null;
}

function drawOverlays(u: uPlot, { data, marker, zones }: OverlayProps, endLabels: boolean): void {
  const { ctx } = u;
  const { left, top, width, height } = u.bbox;
  const ratio = devicePixelRatio || 1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, width, height);
  ctx.clip();

  if (zones) drawZones(u, zones, ratio);
  if (marker) drawMarker(u, marker, ratio);

  ctx.restore();
  if (endLabels) drawEndLabels(u, data, ratio);
}

/**
 * The parity line, a faint wash over the "better" side (below 1), and a label
 * on each side, so the chart says which direction wins without a legend.
 */
function drawZones(u: uPlot, zones: ParityZones, ratio: number): void {
  const { ctx } = u;
  const { left, top, width, height } = u.bbox;
  const y = u.valToPos(1, "y", true);

  ctx.fillStyle = BETTER_WASH;
  ctx.fillRect(left, y, width, top + height - y);

  ctx.strokeStyle = palette.chartReference;
  ctx.lineWidth = ratio;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(left + width, y);
  ctx.stroke();

  ctx.font = scaled(LABEL_FONT, ratio);
  ctx.textAlign = "left";
  const x = left + 8 * ratio;
  haloText(ctx, `↑ ${zones.above}`, x, y - 5 * ratio, "bottom", MUTED, ratio);
  haloText(ctx, `↓ ${zones.below}`, x, y + 5 * ratio, "top", TEXT, ratio);
}

function drawMarker(u: uPlot, marker: ChartMarker, ratio: number): void {
  const { ctx } = u;
  const { left, top, width, height } = u.bbox;
  const x = u.valToPos(marker.n, "x", true);
  if (x < left || x > left + width) return;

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

  // Put the label on whichever side of the line it fits, so it is never clipped.
  ctx.font = scaled(LABEL_FONT, ratio);
  const gap = 6 * ratio;
  const fitsRight = x + gap + ctx.measureText(marker.label).width <= left + width;
  ctx.textAlign = fitsRight ? "left" : "right";
  haloText(ctx, marker.label, x + (fitsRight ? gap : -gap), top + 6 * ratio, "top", TEXT, ratio);
}

/** Text on a surface-coloured pad, so it stays legible over lines and gridlines. */
function haloText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  baseline: "top" | "bottom",
  color: string,
  ratio: number,
): void {
  const w = ctx.measureText(text).width;
  const h = 13 * ratio;
  const x0 = ctx.textAlign === "right" ? x - w : x;
  const y0 = baseline === "top" ? y : y - h;
  ctx.fillStyle = HALO;
  ctx.fillRect(x0 - 3 * ratio, y0 - ratio, w + 6 * ratio, h + 2 * ratio);
  ctx.fillStyle = color;
  ctx.textBaseline = baseline;
  ctx.fillText(text, x, y);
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
