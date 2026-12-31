/**
 * The e2e host pages' fixture card types (plan decision 147): `dev-probe` (`probe.ts`) and the
 * `demo-*` counters, one per non-React framework (`demo/`). `registerFixtureTypes` registers them
 * after the built-in types, so they come last in every type list; the probe only in dev builds,
 * the counters in dev builds and the e2e `demo` build (test/e2e/fixtures/host/demoBuild.mjs). Imported
 * by `src/main.tsx` in dev builds and by `elements.ts`; never in `npm run build`'s output or a
 * package.
 */
import {
  activityType,
  appType,
  approvalsType,
  assistantType,
  containerType,
  debugType,
  dockType,
  fileType,
  linkType,
  noteType,
  queryType,
  shortcutsType,
  templatesType,
  trashType,
} from "@/builtins";
import { type CardTypeDef, registerCardType } from "@/core";
import { builtInTypesAsked } from "@/devParams";
import { demoTypes } from "./demo";
import { probeType } from "./probe";

/** The built-in definitions `?builtInTypes=` may name, by type. */
const BUILT_INS: ReadonlyMap<string, CardTypeDef> = new Map(
  [
    activityType,
    appType,
    approvalsType,
    assistantType,
    containerType,
    debugType,
    dockType,
    fileType,
    linkType,
    noteType,
    queryType,
    shortcutsType,
    templatesType,
    trashType,
  ].map((def): [string, CardTypeDef] => [def.type, def as CardTypeDef]),
);

/**
 * With `?builtInTypes=<type>,…` (src/devParams.ts, decision 323) registers only the built-in types
 * it names, before the mount, and returns true; false without the parameter.
 */
export function registerAskedBuiltIns(): boolean {
  const asked = builtInTypesAsked();
  if (!asked) return false;
  for (const type of asked) {
    const def = BUILT_INS.get(type);
    if (def) registerCardType(def);
  }
  return true;
}

export function registerFixtureTypes(): void {
  if (import.meta.env.DEV) registerCardType(probeType());
  for (const def of demoTypes) registerCardType(def);
}
