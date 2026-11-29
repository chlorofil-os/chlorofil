/**
 * The Lit element's demo page (lit.html, dev server only; decision 238, phase F4):
 * `<chlorofil-lit-workspace>` from src/wrappers/lit.ts rendered by a Lit template, filling the
 * viewport (it and its inner `<chlorofil-workspace>` sized by the page's classes), its inputs from
 * the URL (params.ts) as property bindings, the events that bubble out of it and its `error` kept
 * for the `wrappers` suite, the theme change setting `html.dark`.
 */
import { html, render } from "lit";
import "@/index.css";
import { defineChlorofilLitWorkspace } from "@/wrappers/lit";
import {
  WORKSPACE_EVENT_KEYS,
  WORKSPACE_EVENT_NAMES,
  workspaceEventDetail,
} from "@/wrappers/workspace";
import { followTheme, prepareWrapperPage, recordEvent, rootElement } from "./params";

const inputs = await prepareWrapperPage("lit");
defineChlorofilLitWorkspace();
render(
  html`<chlorofil-lit-workspace
    class="block h-full [&>chlorofil-workspace]:block [&>chlorofil-workspace]:h-full"
    .registry=${inputs.registry}
    .options=${inputs.options}
    .iconResolver=${inputs.iconResolver}
    .routing=${inputs.routing}
    .layout=${inputs.layout}
    .workspaces=${inputs.workspaces}
    .motionScale=${inputs.motionScale}
    @chlorofil-theme-change=${(event: Event) =>
      followTheme(workspaceEventDetail("themeChange", event))}
  ></chlorofil-lit-workspace>`,
  rootElement(),
);
const element = document.querySelector("chlorofil-lit-workspace");
for (const key of WORKSPACE_EVENT_KEYS) {
  if (key === "themeChange") continue;
  element?.addEventListener(WORKSPACE_EVENT_NAMES[key], (event) =>
    recordEvent(key, workspaceEventDetail(key, event)),
  );
}
