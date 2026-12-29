/**
 * The Vue shell's e2e host page (vue.html, dev server only; spec 10-shell-conformance §1): the mount
 * options of the dev-build URL parameters (src/devParams.ts) and `?backend=` (page.ts), the static
 * icons, and the fixture types after the built-in card types.
 */
import { optionsAsked } from "@/devParams";
import { mountChlorofilVue } from "@/shells/vue/mount";
import "@/index.css";
import { backendAsked, iconResolver, preparePage, rootElement } from "./page";
import { registerFixtureTypes } from "./types";

await preparePage();
mountChlorofilVue(rootElement(), { ...optionsAsked(), ...backendAsked(), iconResolver });
registerFixtureTypes();
