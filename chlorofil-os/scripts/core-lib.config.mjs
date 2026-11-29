/**
 * Vite lib build of core. CORE_LIB_ENTRY: the entry, default src/core/index.ts; size.mjs sets
 * the packaged `@chlorofil-os/core` build's `dist/index.js`. MODE=bundle (default): one ES file,
 * Vite lib defaults, into `$CORE_LIB_OUT/bundle`. MODE=modules: preserveModules into
 * `$CORE_LIB_OUT/modules`, for per-file sizes. CORE_LIB_OUT defaults to test/e2e/out/core-lib. Target
 * es2022 like the app build (decision 84).
 */
import { resolve } from "node:path";

const app = resolve(import.meta.dirname, "..");
const modules = process.env.MODE === "modules";
const out = process.env.CORE_LIB_OUT ?? resolve(app, "test", "e2e", "out", "core-lib");
const entry = process.env.CORE_LIB_ENTRY ?? resolve(app, "src/core/index.ts");

export default {
  root: app,
  logLevel: "warn",
  resolve: { alias: { "@": resolve(app, "src") } },
  build: {
    target: "es2022",
    outDir: resolve(out, modules ? "modules" : "bundle"),
    emptyOutDir: true,
    copyPublicDir: false,
    lib: { entry, formats: ["es"], fileName: "core" },
    rollupOptions: modules
      ? {
          output: {
            preserveModules: true,
            entryFileNames: "[name].js",
            preserveModulesRoot: resolve(entry, ".."),
          },
        }
      : {},
  },
};
