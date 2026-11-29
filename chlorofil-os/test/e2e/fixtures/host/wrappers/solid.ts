/**
 * The Solid wrapper's demo page (solid.html, dev server only; decision 238, phase F4):
 * `<ChlorofilWorkspace>` from src/wrappers/solid.ts rendered with Solid's `render` (no JSX, as the
 * Solid adapter), filling the viewport, its inputs from the URL (params.ts), each callback's event
 * kept for the `wrappers` suite, `onThemeChange` setting `html.dark`.
 */
import { createComponent } from "solid-js";
import { render } from "solid-js/web";
import "@/index.css";
import { ChlorofilWorkspace } from "@/wrappers/solid";
import { followTheme, prepareWrapperPage, recordEvent, rootElement } from "./params";

const inputs = await prepareWrapperPage("solid");
render(
  () =>
    createComponent(ChlorofilWorkspace, {
      ...inputs,
      class: "block h-full",
      onFocusChange: (detail) => recordEvent("focusChange", detail),
      onThemeChange: followTheme,
      onSaveError: (detail) => recordEvent("saveError", detail),
      onSyncStatus: (detail) => recordEvent("syncStatus", detail),
      onToolCalled: (detail) => recordEvent("toolCalled", detail),
      onWorkspaceChange: (detail) => recordEvent("workspaceChange", detail),
      onError: (detail) => recordEvent("error", detail),
    }),
  rootElement(),
);
