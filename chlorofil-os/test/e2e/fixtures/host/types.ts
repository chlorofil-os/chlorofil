/**
 * The e2e host pages' fixture card types (plan decision 147): `dev-probe` (`probe.ts`) and the
 * `demo-*` counters, one per non-React framework (`demo/`). `registerFixtureTypes` registers them
 * after the built-in types, so they come last in every type list; the probe only in dev builds,
 * the counters in dev builds and the e2e `demo` build (test/e2e/fixtures/host/demoBuild.mjs). Imported
 * by `src/main.tsx` in dev builds and by `elements.ts`; never in `npm run build`'s output or a
 * package.
 */
import { registerCardType } from "@/core";
import { demoTypes } from "./demo";
import { probeType } from "./probe";

export function registerFixtureTypes(): void {
  if (import.meta.env.DEV) registerCardType(probeType());
  for (const def of demoTypes) registerCardType(def);
}
