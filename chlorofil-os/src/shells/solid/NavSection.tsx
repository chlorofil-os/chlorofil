/**
 * A collapsible panel section (spec 05-shell §2.3, APG disclosure): an `<h2>` button
 * (`<tree id>-heading`, `aria-expanded`, `aria-controls` its tree) that sets
 * `ui.panel.setSection`, then its tree (`children`); collapsed, an empty hidden tree keeps the id.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import type { PanelSection } from "@/core";
import { cn } from "@/lib/cn";
import { focusRing, navSectionHeading } from "@/shell-common/classes";
import { callUi } from "@/shell-common/controller";
import { NAV_TREE_IDS } from "@/shell-common/tree";
import type { SolidShell } from "./shell";
import { Icon } from "./Icon";

export function NavSection(props: {
  shell: SolidShell;
  section: PanelSection;
  title: string;
  collapsed: boolean;
  children?: JSX.Element;
}): JSX.Element {
  const treeId = () => NAV_TREE_IDS[props.section];
  const toggle = () =>
    void callUi(props.shell.context, "ui.panel.setSection", {
      section: props.section,
      collapsed: !props.collapsed,
    });
  return (
    <section aria-labelledby={`${treeId()}-label`} class="mt-2 first:mt-0">
      <h2 id={`${treeId()}-label`}>
        <button
          id={`${treeId()}-heading`}
          type="button"
          aria-expanded={props.collapsed ? "false" : "true"}
          aria-controls={treeId()}
          class={cn(navSectionHeading, focusRing)}
          on:click={toggle}
        >
          <Icon
            icon={{ name: "chevron-down" }}
            px={12}
            iconClass={cn("shrink-0 transition-transform", props.collapsed && "-rotate-90")}
            resolver={props.shell.iconResolver}
          />
          {props.title}
        </button>
      </h2>
      <Show
        when={!props.collapsed}
        fallback={<div id={treeId()} role="tree" aria-label={props.title} hidden />}
      >
        {props.children}
      </Show>
    </section>
  );
}
