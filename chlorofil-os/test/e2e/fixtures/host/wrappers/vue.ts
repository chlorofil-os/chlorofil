/**
 * The Vue wrapper's demo page (vue.html, dev server only; decision 238, phase F4):
 * `<ChlorofilWorkspace>` from src/wrappers/vue.ts in a Vue app filling the viewport, its inputs
 * from the URL (params.ts), each emitted event kept for the `wrappers` suite, `theme-change`
 * setting `html.dark`.
 */
import { createApp, h } from "vue";
import "@/index.css";
import { ChlorofilWorkspace } from "@/wrappers/vue";
import { followTheme, prepareWrapperPage, recordEvent, rootElement } from "./params";

const inputs = await prepareWrapperPage("vue");
createApp({
  render: () =>
    h(ChlorofilWorkspace, {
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
}).mount(rootElement());
