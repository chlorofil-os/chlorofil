import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";

/** `es2022`: the entry uses top-level `await`. */
export default defineConfig({
  plugins: [svelte()],
  build: { target: "es2022" },
});
