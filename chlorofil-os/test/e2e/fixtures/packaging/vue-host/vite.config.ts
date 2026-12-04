import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

/** `es2022`: the entry uses top-level `await`. */
export default defineConfig({
  plugins: [vue()],
  build: { target: "es2022" },
});
