/**
 * The `classic` top bar (spec 05-shell §1.2), as the Solid shell's
 * `TopBar`: `<header>` with the panel toggle, the breadcrumb, Jump to card (`ui.switcher.open`),
 * the theme toggle (naming and showing the theme it switches to), Export, Import, the save status
 * (`<chlorofil-lit-sync-indicator>`), Assistant while offered, the inbox bell and the workspace
 * menu `[⋯]`, each registry control disabled with its tool's reason
 * (decision 67), re-read on every tool list and theme change. Swapped in one frame during a zoom
 * (`data-zoom-swap`, decision 226). Under the bar row, the storage banner and the page-hold
 * indicator (`banners(shell)`).
 */
import { html, nothing, type TemplateResult } from "lit";
import { type JsonObject, selectThemeMode } from "@/core";
import { modKeyShortcut } from "@/lib/dom";
import { callUi } from "@/shell-common/controller";
import { toolReason } from "@/shell-common/controls";
import { jumpLabel } from "@/shell-common/strings";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { banners } from "./Banners";
import { iconButton } from "./controls";
import { attrs } from "./element";
import type { LitShell } from "./shell";

const BAR_ATTRS = { [ZOOM_SWAP_ATTR]: "top-bar" };

/** Renders the classic top bar header. */
export function topBar(shell: LitShell): TemplateResult {
  const { context } = shell;
  const { registry, config, store } = context;
  const { strings } = config;
  const theme = selectThemeMode(store.getState());
  const next = theme === "dark" ? "light" : "dark";
  const why = (tool: string, args: JsonObject = {}) => toolReason(registry, strings, tool, args);
  const call =
    (tool: string, args: JsonObject = {}) =>
    () =>
      void callUi(context, tool, args);
  const offered = registry.listTools("ui").some((tool) => tool.name === "ui.assistant.open");
  return html`<header ${attrs(BAR_ATTRS)} class="shrink-0 border-b border-border bg-card">
    <div class="flex h-12 items-center gap-2 px-3">
      <chlorofil-lit-panel-toggle .shell=${shell}></chlorofil-lit-panel-toggle>
      <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border"></span>
      <chlorofil-lit-breadcrumb .shell=${shell} .navClass=${"flex-1"}></chlorofil-lit-breadcrumb>
      ${iconButton({
        icon: "search",
        label: jumpLabel(strings),
        buttonClass: "shrink-0",
        resolver: shell.iconResolver,
        attrs: { "aria-keyshortcuts": modKeyShortcut("K") },
        onPress: call("ui.switcher.open"),
      })}
      ${iconButton({
        icon: next === "light" ? "sun" : "moon",
        label: next === "light" ? strings.switchToLight : strings.switchToDark,
        reason: why("ui.theme.set", { mode: next }),
        buttonClass: "shrink-0",
        resolver: shell.iconResolver,
        onPress: call("ui.theme.set", { mode: next }),
      })}
      ${iconButton({
        icon: "download",
        label: strings.exportLabel,
        reason: why("workspace.export"),
        buttonClass: "shrink-0",
        resolver: shell.iconResolver,
        onPress: call("workspace.export"),
      })}
      ${iconButton({
        icon: "upload",
        label: strings.importLabelShort,
        reason: why("workspace.import"),
        buttonClass: "shrink-0",
        resolver: shell.iconResolver,
        onPress: call("workspace.import"),
      })}
      <chlorofil-lit-sync-indicator .shell=${shell}></chlorofil-lit-sync-indicator>
      ${offered
        ? iconButton({
            icon: "sparkles",
            label: strings.assistant,
            reason: why("ui.assistant.open"),
            buttonClass: "shrink-0",
            resolver: shell.iconResolver,
            onPress: call("ui.assistant.open"),
          })
        : nothing}
      <chlorofil-lit-inbox-button .shell=${shell}></chlorofil-lit-inbox-button>
      <chlorofil-lit-workspace-menu .shell=${shell}></chlorofil-lit-workspace-menu>
    </div>
    ${banners(shell)}
  </header>`;
}
