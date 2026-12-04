import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** `vitePreprocess` compiles `<script lang="ts">`. */
export default {
  preprocess: vitePreprocess(),
};
