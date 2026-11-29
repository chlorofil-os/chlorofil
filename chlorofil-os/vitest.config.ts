import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Unit tests of `src/core` (`test/unit/core`, plan decision 109), of the headless shell core's
 * controllers in `src/shell-common` (`test/unit/shell-common`, plan decision 229) and of the framework
 * bindings over them (`test/unit/bindings`, plan decision 222 F2): Node environment, no framework
 * plugins, no DOM; `@/` resolves to `src/` as in the app. `solid-js` resolves to its browser
 * build, as in the app: Node's export condition picks the server build, whose effects never run
 * (plan decision 234).
 */
export default defineConfig({
  resolve: {
    alias: [
      { find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) },
      { find: /^solid-js$/, replacement: "solid-js/dist/solid.js" },
    ],
  },
  test: {
    include: [
      "test/unit/core/**/*.test.ts",
      "test/unit/shell-common/**/*.test.ts",
      "test/unit/bindings/**/*.test.ts",
    ],
    environment: "node",
  },
});
