/**
 * The Web Components shell's e2e host page (elements.html, dev server only; spec
 * 10-shell-conformance §1): `<chlorofil-workspace>` with the options of the dev-build URL parameters
 * (src/devParams.ts) and `?backend=` (page.ts), the static icons, the built-in and the fixture card
 * types, and `dark` on `<html>`, which the element reads, following `chlorofil-theme-change` (spec
 * 09-architecture §5). As attributes: `?routing=none`, `?layout=classic` and `?motion=<n>`.
 */
import { registerBuiltInCardTypes } from "@/builtins";
import { stringProp, THEME_CHANGE_EVENT } from "@/core";
import { motionScaleAsked, optionsAsked } from "@/devParams";
import { defineChlorofilElements } from "@/elements/workspace";
import "@/index.css";
import { backendAsked, iconResolver, preparePage } from "./page";
import { registerAskedBuiltIns, registerFixtureTypes } from "./types";

const workspace = document.querySelector("chlorofil-workspace");
if (!workspace) throw new Error("elements.html has no <chlorofil-workspace>");
const query = new URLSearchParams(location.search);
if (query.get("routing") === "none") workspace.setAttribute("routing", "none");
const layout = query.get("layout");
if (layout) workspace.setAttribute("layout", layout);
const motionScale = motionScaleAsked();
if (motionScale !== undefined) workspace.setAttribute("motion-scale", String(motionScale));
workspace.options = { ...optionsAsked(), ...backendAsked() };
workspace.iconResolver = iconResolver;
workspace.addEventListener(THEME_CHANGE_EVENT, (event) => {
  const detail: unknown = event instanceof CustomEvent ? event.detail : undefined;
  document.documentElement.classList.toggle("dark", stringProp(detail, "mode") === "dark");
});
await preparePage();
if (!registerAskedBuiltIns()) registerBuiltInCardTypes();
registerFixtureTypes();
defineChlorofilElements();
