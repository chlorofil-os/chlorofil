<script lang="ts">
  /**
   * The `classic` top bar (spec 05-shell §1.2), as the React shell's `TopBar`: `<header>` h-12
   * with the panel toggle, the breadcrumb, Jump to card (`ui.switcher.open`), the theme toggle
   * (naming and showing the theme it switches to), Export, Import, the save status, Assistant
   * while offered, the bell while the backend offers notifications (spec 05-shell §5.3) and the
   * workspace menu `[⋯]`; each registry control disabled with its tool's reason (decision 67).
   * Under the bar row, the storage banner and the page-hold indicator (`Banners.svelte`). Swapped
   * in one frame during a zoom (`data-zoom-swap`, decision 226).
   */
  import { type JsonObject, selectThemeMode } from "@/core";
  import { controllerState } from "@/bindings/svelte";
  import { modKeyShortcut } from "@/lib/dom";
  import { callUi } from "@/shell-common/controller";
  import { toolReason } from "@/shell-common/controls";
  import { jumpLabel } from "@/shell-common/strings";
  import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
  import { toolsCurrent, workspaceCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import Banners from "./Banners.svelte";
  import Breadcrumb from "./Breadcrumb.svelte";
  import IconButton from "./IconButton.svelte";
  import InboxButton from "./InboxButton.svelte";
  import PanelToggle from "./PanelToggle.svelte";
  import SyncIndicator from "./SyncIndicator.svelte";
  import WorkspaceMenu from "./WorkspaceMenu.svelte";

  let { shell }: { shell: SvelteShell } = $props();
  const { context } = shell;
  const { registry, config } = context;
  const { strings } = config;
  const revision = toolsCurrent(registry);
  const inbox = controllerState(shell.inbox, (now) => now.model);
  const theme = workspaceCurrent(context.store, selectThemeMode);
  const next = $derived(theme.current === "dark" ? "light" : "dark");
  const why = (tool: string, args: JsonObject = {}) => {
    void revision.current;
    return toolReason(registry, strings, tool, args);
  };
  const offered = $derived.by(() => {
    void revision.current;
    return registry.listTools("ui").some((tool) => tool.name === "ui.assistant.open");
  });
  const call = (tool: string, args: JsonObject = {}) => void callUi(context, tool, args);
  const barAttrs = { [ZOOM_SWAP_ATTR]: "top-bar" };
  const jumpAttrs = { "aria-keyshortcuts": modKeyShortcut("K") };
</script>

<header {...barAttrs} class="shrink-0 border-b border-border bg-card">
  <div class="flex h-12 items-center gap-2 px-3">
    <PanelToggle {shell} />
    <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border"></span>
    <Breadcrumb {shell} navClass="flex-1" />
    <IconButton
      {...jumpAttrs}
      icon="search"
      label={jumpLabel(strings)}
      buttonClass="shrink-0"
      resolver={shell.iconResolver}
      onclick={() => call("ui.switcher.open")}
    />
    <IconButton
      icon={next === "light" ? "sun" : "moon"}
      label={next === "light" ? strings.switchToLight : strings.switchToDark}
      reason={why("ui.theme.set", { mode: next })}
      buttonClass="shrink-0"
      resolver={shell.iconResolver}
      onclick={() => call("ui.theme.set", { mode: next })}
    />
    <IconButton
      icon="download"
      label={strings.exportLabel}
      reason={why("workspace.export")}
      buttonClass="shrink-0"
      resolver={shell.iconResolver}
      onclick={() => call("workspace.export")}
    />
    <IconButton
      icon="upload"
      label={strings.importLabelShort}
      reason={why("workspace.import")}
      buttonClass="shrink-0"
      resolver={shell.iconResolver}
      onclick={() => call("workspace.import")}
    />
    <SyncIndicator {shell} />
    {#if offered}
      <IconButton
        icon="sparkles"
        label={strings.assistant}
        reason={why("ui.assistant.open")}
        buttonClass="shrink-0"
        resolver={shell.iconResolver}
        onclick={() => call("ui.assistant.open")}
      />
    {/if}
    {#if inbox.current}
      <InboxButton {shell} inbox={inbox.current} />
    {/if}
    <WorkspaceMenu {shell} />
  </div>
  <Banners {shell} />
</header>
