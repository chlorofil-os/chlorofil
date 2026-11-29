/**
 * The e2e `demo` build (plan Phase 9c, decision 147): a production build of index.html with the
 * fixture counters registered (`src/main.tsx`'s dev-only fixture import switched on; the probe
 * stays dev-only, `types.ts`) and each non-React framework runtime in its own `runtime-<fw>`
 * chunk apart from the views (spec 05-shell §10). `demoBuildPlugins()` are the Vite plugins that
 * make a build of vite.config.ts that build; test/e2e/setup.mjs and scripts/size.mjs use them.
 */
import { join } from "node:path";

const MAIN = join(import.meta.dirname, "..", "..", "..", "..", "src", "main.tsx");
const FIXTURE_IMPORT = 'import.meta.env.DEV ? await import("../test/e2e/fixtures/host/types")';

/**
 * The framework runtimes the counters use, each its own lazily loaded chunk; none in the main
 * chunk.
 */
export const RUNTIMES = [
  ["runtime-vue", /\/node_modules\/(vue|@vue\/[^/]+)\//],
  ["runtime-svelte", /\/node_modules\/(svelte|esm-env|clsx)\//],
  ["runtime-solid", /\/node_modules\/solid-js\//],
  ["runtime-lit", /\/node_modules\/(lit|lit-html|lit-element|@lit\/reactive-element)\//],
];

/** The demo build's plugins: main.tsx's fixture import in production, the runtime chunks. */
export function demoBuildPlugins() {
  return [
    {
      name: "chlorofil-demo-build",
      enforce: "pre",
      config: () => ({
        build: {
          rollupOptions: {
            output: {
              manualChunks: (id) => RUNTIMES.find(([, pattern]) => pattern.test(id))?.[0],
            },
          },
        },
      }),
      transform(code, id) {
        if (id.split("?")[0] !== MAIN) return null;
        if (!code.includes(FIXTURE_IMPORT))
          throw new Error(`demo build: src/main.tsx has no ${FIXTURE_IMPORT}`);
        return code.replace(FIXTURE_IMPORT, FIXTURE_IMPORT.replace("import.meta.env.DEV", "true"));
      },
    },
  ];
}
