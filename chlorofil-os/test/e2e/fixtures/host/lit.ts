/**
 * The Lit shell's e2e host page (lit.html, dev server only; spec 10-shell-conformance §1): the mount
 * options of the dev-build URL parameters (src/devParams.ts) and `?backend=` (page.ts), the static
 * icons, and the fixture types after the built-in card types.
 * `litQuiet` comes first: it silences the "Lit is in dev mode" warning of the dev build, which the
 * suites' console checks count.
 */
import "./demo/litQuiet";
import { optionsAsked } from "@/devParams";
import { mountChlorofilLit } from "@/shells/lit/mount";
import "@/index.css";
import { backendAsked, iconResolver, preparePage, rootElement } from "./page";
import { registerAskedBuiltIns, registerFixtureTypes } from "./types";

await preparePage();
registerAskedBuiltIns();
mountChlorofilLit(rootElement(), { ...optionsAsked(), ...backendAsked(), iconResolver });
registerFixtureTypes();
