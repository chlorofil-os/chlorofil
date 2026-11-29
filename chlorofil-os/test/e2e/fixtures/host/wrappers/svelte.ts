/**
 * The Svelte wrapper's demo page (svelte.html, dev server only; decision 238, phase F4):
 * `<ChlorofilWorkspace>` from src/wrappers/svelte.ts mounted with Svelte 5's `mount`, filling the
 * viewport, its inputs from the URL (params.ts), each callback's event kept for the `wrappers`
 * suite, `onthemechange` setting `html.dark`.
 */
import { mount } from "svelte";
import "@/index.css";
import { ChlorofilWorkspace } from "@/wrappers/svelte";
import { followTheme, prepareWrapperPage, recordEvent, rootElement } from "./params";

const inputs = await prepareWrapperPage("svelte");
mount(ChlorofilWorkspace, {
  target: rootElement(),
  props: {
    ...inputs,
    class: "block h-full",
    onfocuschange: (detail) => recordEvent("focusChange", detail),
    onthemechange: followTheme,
    onsaveerror: (detail) => recordEvent("saveError", detail),
    onsyncstatus: (detail) => recordEvent("syncStatus", detail),
    ontoolcalled: (detail) => recordEvent("toolCalled", detail),
    onworkspacechange: (detail) => recordEvent("workspaceChange", detail),
    onerror: (detail) => recordEvent("error", detail),
  },
});
