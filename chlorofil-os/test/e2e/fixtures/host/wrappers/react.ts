/**
 * The React wrapper's demo page (react.html, dev server only; decision 280):
 * `<ChlorofilWorkspace>` from src/wrappers/react.ts rendered with React 18's `createRoot` under
 * `StrictMode` (no JSX, as the wrapper), filling the viewport, its inputs from the URL (params.ts),
 * each callback's event kept for the `wrappers` suite, `onThemeChange` setting `html.dark`.
 */
import { createElement, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/index.css";
import { ChlorofilWorkspace } from "@/wrappers/react";
import { followTheme, prepareWrapperPage, recordEvent, rootElement } from "./params";

const inputs = await prepareWrapperPage("react");
createRoot(rootElement()).render(
  createElement(
    StrictMode,
    null,
    createElement(ChlorofilWorkspace, {
      ...inputs,
      className: "block h-full",
      onFocusChange: (detail) => recordEvent("focusChange", detail),
      onThemeChange: followTheme,
      onSaveError: (detail) => recordEvent("saveError", detail),
      onSyncStatus: (detail) => recordEvent("syncStatus", detail),
      onToolCalled: (detail) => recordEvent("toolCalled", detail),
      onWorkspaceChange: (detail) => recordEvent("workspaceChange", detail),
      onError: (detail) => recordEvent("error", detail),
    }),
  ),
);
