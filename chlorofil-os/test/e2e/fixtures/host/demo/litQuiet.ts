/**
 * Silences Lit's one-time "Lit is in dev mode" console warning for the Lit demo card fixture
 * (spec 03-views §2): the dev server resolves Lit's `development` build, which issues it once per
 * page unless its code `dev-mode` is already in `globalThis.litIssuedWarnings`, Lit's own opt-out.
 * Imported before `lit` by `lit.view.ts` and by the Lit shell's host page (`lit.ts`), so it runs
 * before Lit's module issues the warning. Only these fixtures are affected: an app's own Lit views
 * keep the warning, and `bindings/lit.ts` does not touch it.
 */
const lit = globalThis as { litIssuedWarnings?: Set<string> };
(lit.litIssuedWarnings ??= new Set()).add("dev-mode");

export {};
