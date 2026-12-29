<script lang="ts">
  /**
   * The navigation panel toggle, in the stage title bar (`cards`) or the top bar (`classic`); a
   * press on it is not "outside" the overlay panel.
   */
  import { controllerState } from "@/bindings/svelte";
  import { modKeyShortcut } from "@/lib/dom";
  import { NAV_PANEL_ID, PANEL_TOGGLE_ATTR } from "@/shell-common/tree";
  import type { SvelteShell } from "./shell";
  import IconButton from "./IconButton.svelte";

  let { shell }: { shell: SvelteShell } = $props();
  const { strings } = shell.context.config;
  const open = controllerState(shell.panel, (now) => now.view.open);
  const attrs = {
    [PANEL_TOGGLE_ATTR]: "",
    "aria-controls": NAV_PANEL_ID,
    "aria-keyshortcuts": modKeyShortcut("\\"),
  };
</script>

<IconButton
  {...attrs}
  icon={open.current ? "panel-left-close" : "panel-left-open"}
  label={open.current ? strings.hidePanel : strings.showPanel}
  aria-expanded={open.current ? "true" : "false"}
  resolver={shell.iconResolver}
  buttonClass="shrink-0"
  onclick={() => shell.panel.toggle()}
/>
