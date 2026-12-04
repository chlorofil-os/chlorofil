import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

/** `es2022`: the entry uses top-level `await`. */
export default defineConfig({
  plugins: [solid()],
  build: { target: "es2022" },
});
