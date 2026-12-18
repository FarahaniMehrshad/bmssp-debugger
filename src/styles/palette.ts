/**
 * Colour tokens shared by CSS and by SVG attributes.
 *
 * SVG paints are attributes rather than classes, so the canvas needs the values
 * in TypeScript; `global.css` mirrors the same values as custom properties for
 * everything that is styled declaratively. One source of meaning, two syntaxes.
 */
export const palette = {
  frontier: "#4d8dff",
  complete: "#3fd0c9",
  pivot: "#f2b544",
  witness: "#9b8cff",
  active: "#ffc24d",
  probe: "#ffe3a3",
  danger: "#ff7a8a",
  /** The Dijkstra baseline, wherever it is set against BMSSP. */
  baseline: "#ff7a8a",

  vertexFill: "#141d30",
  vertexStroke: "#33415a",
  vertexLabel: "#8494b0",
  queuedStroke: "#3b5580",

  witnessFill: "#241f4a",
  witnessLabel: "#d6cfff",
  frontierFill: "#13203c",
  frontierLabel: "#cfe0ff",
  completeFill: "#0f2e2c",
  completeLabel: "#c4fbf6",
  pivotFill: "#2c2410",
  pivotLabel: "#ffe1a6",
  relaxedFill: "#3a2c0d",
  relaxedLabel: "#fff0cf",
  focusRing: "#ffffff",
  sourceRing: "#eaf1ff",

  edgeIdle: "#2c384e",
  edgeTree: "#3a63b8",
  edgeLabel: "#93a5c4",
  edgeLabelActive: "#ffd88a",

  // One hue per branch of the shortest-path tree out of s, in this order.
  // The dataviz reference palette's dark steps; validated against the canvas
  // (#0b1220, dark, adjacent pairs): lightness band, chroma, CVD and
  // normal-vision separation and 3:1 contrast all pass. Branches can meet
  // anywhere on a drawing, and not every non-adjacent pair clears those floors
  // (orange/red and aqua/magenta are closest), so the arrows still carry the path.
  pathColors: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],

  distanceUnknown: "#68758e",
  distanceKnown: "#8ceae2",

  // Benchmark chart marks. Validated with the dataviz palette checker against
  // the panel surface (#0f1a2e, dark, all pairs): lightness band, chroma and
  // normal-vision separation pass; red↔aqua sits in the CVD 6–8 band, so the
  // charts also carry direct end labels, a legend and a table view.
  chartDijkstra: "#e66767",
  chartBmssp: "#4d8dff",
  chartBmsspFixed: "#199e70",
  chartGrid: "rgba(150, 180, 255, 0.10)",
  chartAxis: "#7d8ba6",
  chartReference: "rgba(201, 213, 236, 0.45)",
} as const;

export type PaletteKey = keyof typeof palette;
