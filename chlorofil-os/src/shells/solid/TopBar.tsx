/**
 * The `classic` top bar (spec 05-shell §1.2), as the React shell's `TopBar`: `<header>` with the
 * panel toggle, the breadcrumb, Jump to card (`ui.switcher.open`), the theme toggle (naming and
 * showing the theme it switches to), Export, Import, the save status, Assistant while offered, the
 * inbox bell (`InboxButton`) and the workspace menu `[⋯]`; under the bar row, the storage banner
 * and the page-hold indicator (`Banners`). Each registry control disabled with its tool's reason
 * (decision 67). Swapped in one frame during a zoom (`data-zoom-swap`, decision 226).
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX, Show } from "solid-js";
import { type JsonObject, selectThemeMode } from "@/core";
import { useControllerSelect, useWorkspace } from "@/bindings/solid";
import { modKeyShortcut } from "@/lib/dom";
import { callUi } from "@/shell-common/controller";
import { toolReason } from "@/shell-common/controls";
import { jumpLabel } from "@/shell-common/strings";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { toolsAccessor } from "./reactive";
import type { SolidShell } from "./shell";
import { Banners } from "./Banners";
import { Breadcrumb } from "./Breadcrumb";
import { IconButton } from "./IconButton";
import { InboxButton } from "./InboxButton";
import { PanelToggle } from "./PanelToggle";
import { SyncIndicator } from "./SyncIndicator";
import { WorkspaceMenu } from "./WorkspaceMenu";

export function TopBar(props: { shell: SolidShell; children?: JSX.Element }): JSX.Element {
  const { shell } = props;
  const { context } = shell;
  const { registry, config } = context;
  const { strings } = config;
  const revision = toolsAccessor(registry);
  const theme = useWorkspace(context.store, selectThemeMode);
  const next = createMemo(() => (theme() === "dark" ? "light" : "dark"));
  const inbox = useControllerSelect(shell.inbox, (now) => now.model);
  const why = (tool: string, args: JsonObject = {}) => {
    revision();
    return toolReason(registry, strings, tool, args);
  };
  const offered = createMemo(() => {
    revision();
    return registry.listTools("ui").some((tool) => tool.name === "ui.assistant.open");
  });
  const call =
    (tool: string, args: JsonObject = {}) =>
    () =>
      void callUi(context, tool, args);
  const barAttrs = { [ZOOM_SWAP_ATTR]: "top-bar" };
  return (
    <header {...barAttrs} class="shrink-0 border-b border-border bg-card">
      <div class="flex h-12 items-center gap-2 px-3">
        <PanelToggle shell={shell} />
        <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border" />
        <Breadcrumb shell={shell} navClass="flex-1" />
        <IconButton
          aria-keyshortcuts={modKeyShortcut("K")}
          icon="search"
          label={jumpLabel(strings)}
          buttonClass="shrink-0"
          resolver={shell.iconResolver}
          onPress={call("ui.switcher.open")}
        />
        <IconButton
          icon={next() === "light" ? "sun" : "moon"}
          label={next() === "light" ? strings.switchToLight : strings.switchToDark}
          reason={why("ui.theme.set", { mode: next() })}
          buttonClass="shrink-0"
          resolver={shell.iconResolver}
          onPress={() => {
            call("ui.theme.set", { mode: next() })();
          }}
        />
        <IconButton
          icon="download"
          label={strings.exportLabel}
          reason={why("workspace.export")}
          buttonClass="shrink-0"
          resolver={shell.iconResolver}
          onPress={call("workspace.export")}
        />
        <IconButton
          icon="upload"
          label={strings.importLabelShort}
          reason={why("workspace.import")}
          buttonClass="shrink-0"
          resolver={shell.iconResolver}
          onPress={call("workspace.import")}
        />
        <SyncIndicator shell={shell} />
        <Show when={offered()}>
          <IconButton
            icon="sparkles"
            label={strings.assistant}
            reason={why("ui.assistant.open")}
            buttonClass="shrink-0"
            resolver={shell.iconResolver}
            onPress={call("ui.assistant.open")}
          />
        </Show>
        <Show when={inbox()}>{(model) => <InboxButton shell={shell} inbox={model()} />}</Show>
        <WorkspaceMenu shell={shell} />
      </div>
      <Banners shell={shell} />
    </header>
  );
}
