/**
 * A `.vue` single-file component as TypeScript sees it (decision 222): `@vitejs/plugin-vue`
 * compiles the SFCs of src/shells/vue/; `tsc -b` types their imports as components and does not
 * check their templates (no vue-tsc in the toolchain), so the SFCs keep their logic in the typed
 * `.ts` modules next to them.
 */
declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent<object, object, unknown>;
  export default component;
}
