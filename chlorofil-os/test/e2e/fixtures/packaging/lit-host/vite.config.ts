import { defineConfig } from "vite";

/** `es2022`: the entry uses top-level `await`. Lit needs no plugin. */
export default defineConfig({
  build: { target: "es2022" },
});
