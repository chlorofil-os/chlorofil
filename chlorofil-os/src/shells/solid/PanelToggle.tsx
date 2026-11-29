/**
 * The navigation panel toggle (spec 05-shell §1.2, §2.3): `[≡]` in the stage title bar (`cards`)
 * or the top bar (`classic`), `ui.panel.toggle` through the panel controller; its label and icon
 * follow the open state, it controls `#chlorofil-nav-panel`, and a press on it is not "outside"
 * the overlay panel.
 *
 * @jsxImportSource solid-js
 */
import type { JSX } from "solid-js";
import { useControllerSelect } from "@/bindings/solid";
import { modKeyShortcut } from "@/lib/dom";
import { NAV_PANEL_ID, PANEL_TOGGLE_ATTR } from "@/shell-common/tree";
import type { SolidShell } from "./shell";
import { IconButton } from "./IconButton";

export function PanelToggle(props: { shell: SolidShell }): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const open = useControllerSelect(shell.panel, (now) => now.view.open);
  const attrs = {
    [PANEL_TOGGLE_ATTR]: "",
    "aria-controls": NAV_PANEL_ID,
    "aria-keyshortcuts": modKeyShortcut("\\"),
  };
  return (
    <IconButton
      {...attrs}
      icon={open() ? "panel-left-close" : "panel-left-open"}
      label={open() ? strings.hidePanel : strings.showPanel}
      aria-expanded={open() ? "true" : "false"}
      resolver={shell.iconResolver}
      buttonClass="shrink-0"
      onPress={() => {
        shell.panel.toggle();
      }}
    />
  );
}
