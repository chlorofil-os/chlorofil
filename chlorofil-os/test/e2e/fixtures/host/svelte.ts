/**
 * The Svelte shell's e2e host page (svelte.html, dev server only; spec 10-shell-conformance §1): the mount
 * options of the dev-build URL parameters (src/devParams.ts) and `?backend=` (page.ts), the static
 * icons, and the fixture types after the built-in card types.
 */
import { optionsAsked } from "@/devParams";
import { mountChlorofilSvelte } from "@/shells/svelte/mount";
import "@/index.css";
import { backendAsked, iconResolver, preparePage, rootElement } from "./page";
import { registerAskedBuiltIns, registerFixtureTypes } from "./types";

await preparePage();
registerAskedBuiltIns();
mountChlorofilSvelte(rootElement(), { ...optionsAsked(), ...backendAsked(), iconResolver });
registerFixtureTypes();
