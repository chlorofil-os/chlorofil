import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import vue from "@vitejs/plugin-vue";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import solid from "vite-plugin-solid";
import { fileURLToPath, URL } from "node:url";

const usePolling = process.env["CHOKIDAR_USEPOLLING"] === "true";

/**
 * The address the dev server binds: loopback unless `CHLOROFIL_DEV_HOST` names another (the compose
 * `web` service sets `0.0.0.0` inside its container). The server proxies the dev assistant
 * backend, which has no auth, so it stays off the network by default.
 */
const DEV_HOST = process.env["CHLOROFIL_DEV_HOST"] ?? "127.0.0.1";

/**
 * The reference assistant backend for local development (contract/dev/assistant.mjs, plan
 * decisions 89, 117), reached through the dev server so the browser needs only its port and the
 * backend no CORS: the app's `?assistant=dev` posts to `/dev-assistant/…`. Default: the backend
 * on this host's loopback; the compose `web` service sets its `assistant-dev` service.
 */
const DEV_ASSISTANT = process.env["CHLOROFIL_DEV_ASSISTANT"] ?? "http://127.0.0.1:4013";

/**
 * lucide-react's per-icon dynamic imports (components/icons.ts), served as they are in dev:
 * pre-bundling them makes some 1,500 chunks on every cold dev-server start.
 */
const ICON_IMPORTS = "lucide-react/dynamicIconImports";

/**
 * The native Solid shell's JSX (src/shells/solid, decision 241): compiled by vite-plugin-solid
 * alone, without the React plugin's Fast Refresh or Solid's own hot reload, so every other `.tsx`
 * stays React's.
 */
const SOLID_JSX = /[\\/]src[\\/]shells[\\/]solid[\\/][^?]*\.tsx(\?|$)/;

export default defineConfig({
  plugins: [
    react({ exclude: SOLID_JSX }),
    vue(),
    svelte({ include: ["**/*.svelte"] }),
    solid({ include: SOLID_JSX, hot: false }),
  ],
  define: {
    __VUE_OPTIONS_API__: "false",
    __VUE_PROD_DEVTOOLS__: "false",
    __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "false",
  },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  build: {
    target: "es2022",
  },
  optimizeDeps: { exclude: [ICON_IMPORTS] },
  server: {
    host: DEV_HOST,
    port: 9000,
    proxy: {
      "/dev-assistant": {
        target: DEV_ASSISTANT,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/dev-assistant/, ""),
      },
    },
    watch: {
      ignored: ["**/test/e2e/out/**", "**/tmp/**"],
      ...(usePolling ? { usePolling: true, interval: 300 } : {}),
    },
  },
});
