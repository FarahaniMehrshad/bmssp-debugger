/// <reference types="vitest/config" />
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // The core is pure TypeScript and the component tests render to a string,
    // so no DOM implementation is needed.
    environment: "node",
    // native/test checks the C++ engine against the TS one (skipped if unbuilt).
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "native/test/**/*.test.ts"],
  },
});
