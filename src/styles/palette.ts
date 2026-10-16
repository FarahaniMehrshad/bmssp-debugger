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

  distanceUnknown: "#68758e",
  distanceKnown: "#8ceae2",
} as const;

export type PaletteKey = keyof typeof palette;
