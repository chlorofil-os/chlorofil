/**
 * The `counter` demo types (e2e fixtures), one per framework adapter (spec 03-views §2). Each
 * `import()` is the type's only reference to its views module, so the framework runtime is a
 * separate chunk.
 */
import { counterType } from "./counter";

export const demoTypes = [
  counterType("demo-vue", "Vue counter", () => import("./vue.view")),
  counterType("demo-svelte", "Svelte counter", () => import("./svelte.view")),
  counterType("demo-solid", "Solid counter", () => import("./solid.view")),
  counterType("demo-lit", "Lit counter", () => import("./lit.view")),
];
