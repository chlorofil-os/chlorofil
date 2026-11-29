<script lang="ts">
  /**
   * The navigation panel toggle (spec 05-shell §1.2, §2.3): `[≡]` in the stage title bar
   * (`cards`) or the top bar (`classic`), `ui.panel.toggle` through the panel controller; its
   * label and icon follow the open state, it controls `#chlorofil-nav-panel`, and a press on it is
   * not "outside" the overlay panel.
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
