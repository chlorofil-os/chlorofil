import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * The unit tests: Node environment, no framework plugins, no DOM; `@/` resolves to `src/` as in the
 * app. `solid-js` resolves to its browser build, as in the app: Node's export condition picks the
 * server build, whose effects never run (plan decision 234).
 */
export default defineConfig({
  resolve: {
    alias: [
      { find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) },
      { find: /^solid-js$/, replacement: "solid-js/dist/solid.js" },
    ],
  },
  test: {
    include: ["test/unit/**/*.test.ts"],
    environment: "node",
  },
});
