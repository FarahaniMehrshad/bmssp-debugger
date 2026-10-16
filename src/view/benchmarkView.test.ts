import { describe, expect, it } from "vitest";
import { summarize, type RatioPoint } from "../core/bench/aggregate";
import { parseSweepJson, pointsToCsv, sweepToJson } from "../core/bench/export";
import { DEFAULT_SWEEP_CONFIG, runSweep, type SweepPoint } from "../core/bench/sweep";
import { OP_KINDS } from "../core/metrics/OpCounts";
import {
  buildBreakdown,
  buildMetricChart,
  buildRatioChart,
  buildResultRows,
  compact,
  describeCrossover,
  formatMs,
  SERIES_COLORS,
} from "./benchmarkView";

let tick = 0;
const points: SweepPoint[] = [
  ...runSweep(
    { ...DEFAULT_SWEEP_CONFIG, sizes: [64, 128, 256], seeds: 2, jitWarmup: 0, warmup: 0, repeats: 1, fixedParams: { k: 3, t: 2 } },
    () => tick++,
  ),
].flatMap((e) => (e.type === "point" ? [e.point] : []));
const { summaries, ratios } = summarize(points);

const ratiosAlong = (f: (n: number) => number): RatioPoint[] =>
  [1e3, 4e3, 16e3, 64e3].map((n) => ({ series: "bmssp", n, opsRatio: f(n), timeRatio: f(n) }));

describe("formatting", () => {
  it("compacts counts and durations", () => {
    expect([compact(950), compact(1024), compact(65536), compact(1_048_576), compact(2.5e9)]).toEqual([
      "950", "1.0k", "66k", "1.05M", "2.50B",
    ]);
    expect([formatMs(0.5), formatMs(42), formatMs(1500)]).toEqual(["0.50 ms", "42 ms", "1.50 s"]);
  });
});

describe("buildMetricChart", () => {
  it("gives every series one value per size, in a fixed colour", () => {
    const chart = buildMetricChart(summaries, "totalOps");
    expect(chart.xs).toEqual([64, 128, 256]);
    expect(chart.series.map((s) => s.id)).toEqual(["dijkstra", "bmssp", "bmssp-fixed"]);
    expect(chart.series.map((s) => s.color)).toEqual([SERIES_COLORS.dijkstra, SERIES_COLORS.bmssp, SERIES_COLORS["bmssp-fixed"]]);
    for (const s of chart.series) expect(s.values.every((v) => typeof v === "number" && v > 0)).toBe(true);
  });
});

describe("buildRatioChart", () => {
  it("fits a trend through the paper series and keeps the overlay as measured data", () => {
    const chart = buildRatioChart(ratios, "opsRatio");
    expect(chart.series.map((s) => s.id)).toEqual(["bmssp", "bmssp-fixed", "trend"]);
    expect(chart.series.find((s) => s.id === "trend")?.fitted).toBe(true);
  });

  it("extends the x range to a nearby projected crossover so the fit reaches 1", () => {
    // (n / 2e5)^-0.2 crosses 1 at 200k, ~3× past the last size.
    const chart = buildRatioChart(ratiosAlong((n) => (n / 2e5) ** -0.2), "opsRatio");
    expect(chart.trend.status).toBe("projected");
    expect(chart.xs.at(-1)).toBeGreaterThan(2e5);
    const fit = chart.series.find((s) => s.id === "trend");
    expect(fit?.values.at(-1)).toBeLessThan(1);
    // The measured line has no value at the projection-only x.
    expect(chart.series.find((s) => s.id === "bmssp")?.values.at(-1)).toBeNull();
  });

  it("does not stretch the axis to a crossover far beyond the data", () => {
    const chart = buildRatioChart(ratiosAlong((n) => (n / 1e9) ** -0.2), "opsRatio");
    expect(chart.trend.status).toBe("projected");
    expect(chart.xs.at(-1)).toBe(64e3);
  });
});

describe("describeCrossover", () => {
  it("says plainly when a crossover was measured, and flags projections as extrapolated", () => {
    const measured = describeCrossover({ status: "measured", slope: -0.1, intercept: 0, r2: 0.97, crossoverN: 703_000 }, 1 << 20, "operations");
    expect(measured.tone).toBe("measured");
    expect(measured.headline).toBe("BMSSP ahead on operations from ≈ 703k vertices");
    const projected = describeCrossover({ status: "projected", slope: -0.2, intercept: 3, r2: 0.86, crossoverN: 1_460_000 }, 1 << 20, "wall-clock time");
    expect(projected.tone).toBe("projected");
    expect(projected.detail).toContain("Extrapolated");
    expect(projected.detail).toContain("not observed");
    expect(describeCrossover({ status: "diverging", slope: 0.1, intercept: 0, r2: 0.5, crossoverN: null }, 10, "x").tone).toBe("none");
  });
});

describe("breakdown and table", () => {
  it("scales every category against the single largest cell", () => {
    const rows = buildBreakdown(summaries, 256);
    expect(rows.map((r) => r.kind)).toEqual([...OP_KINDS]);
    const shares = rows.flatMap((r) => r.values.map((v) => v.share));
    expect(Math.max(...shares)).toBe(1);
    expect(shares.every((s) => s >= 0 && s <= 1)).toBe(true);
  });

  it("lists every size with each series and the paper ratio", () => {
    const rows = buildResultRows(summaries, ratios);
    expect(rows.map((r) => r.n)).toEqual([64, 128, 256]);
    expect(rows[0].cells.map((c) => c.series)).toEqual(["dijkstra", "bmssp", "bmssp-fixed"]);
    expect(rows.every((r) => r.allCorrect && r.opsRatio !== null)).toBe(true);
  });
});

describe("export", () => {
  it("writes one CSV row per point with a fixed column count", () => {
    const csv = pointsToCsv(points).trimEnd().split("\n");
    expect(csv).toHaveLength(points.length + 1);
    const width = csv[0].split(",").length;
    expect(csv.every((line) => line.split(",").length === width)).toBe(true);
    expect(csv[0]).toContain("ops_compare");
  });

  it("writes JSON with config, points, summaries and both trends", () => {
    const parsed = JSON.parse(sweepToJson(DEFAULT_SWEEP_CONFIG, points)) as Record<string, unknown>;
    expect(parsed.format).toBe("bmssp-tracer/benchmark@1");
    expect((parsed.points as unknown[]).length).toBe(points.length);
    expect(parsed.trends).toHaveProperty("ops.status");
    expect(parsed.trends).toHaveProperty("time.status");
  });
});

describe("import", () => {
  it("round-trips an exported run", () => {
    const imported = parseSweepJson(sweepToJson(DEFAULT_SWEEP_CONFIG, points));
    expect(imported.points).toEqual(points);
    expect(imported.config.sizes).toEqual(DEFAULT_SWEEP_CONFIG.sizes);
  });

  it("explains what is wrong with a bad file", () => {
    expect(() => parseSweepJson("{nope")).toThrow("not a JSON file");
    expect(() => parseSweepJson(JSON.stringify({ format: "other" }))).toThrow("unknown format");
    const good = JSON.parse(sweepToJson(DEFAULT_SWEEP_CONFIG, points)) as { points: Record<string, unknown>[] };
    good.points[2] = { ...good.points[2], series: "quicksort" };
    expect(() => parseSweepJson(JSON.stringify(good))).toThrow("point 3: unknown series");
  });
});
