import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

/*
 * Self-hosted fonts.
 *
 * These packages ship the .woff2 files themselves; Vite resolves the @font-face
 * `src` URLs at build time and emits the files into the bundle, so the running
 * app never contacts a font CDN. Nothing here reaches the network at runtime.
 *
 * Each file declares one @font-face per Unicode subset, so the browser fetches
 * only the subsets a page actually uses. To emit fewer files, narrow these to
 * the Latin subsets: "@fontsource/ibm-plex-sans/latin-400.css", and so on.
 */
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/700.css";

import App from "./App";
import "./styles/global.css";

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root element");

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
