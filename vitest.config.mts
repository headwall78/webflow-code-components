import { defineConfig } from "vitest/config";

// Vite compiles TSX itself using `"jsx": "react-jsx"` from tsconfig.json, so no
// React plugin is needed (and @vitejs/plugin-react conflicts with the Webflow
// CLI's Babel version).
export default defineConfig({
  test: {
    environment: "jsdom",
    setupFiles: "./test/setup.ts",
    include: ["src/**/*.test.{ts,tsx}"],
    css: false,
  },
});
