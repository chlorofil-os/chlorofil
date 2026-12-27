/**
 * One navigation panel tree (spec 05-shell §2.3, 10-shell-conformance §3.4; WAI-ARIA APG tree
 * view): Pinned, Recent (flat) or Cards (the hierarchy, multi-selectable). 32px rows (44px on
 * coarse pointers) with the chevron (pointer-only, hidden from the accessibility tree), the type
 * icon, the title (the home path as tooltip, never a number), the summary badge and the hover `⋮`
 * (pointer-only too). The tab stop, the keys, the clicks, the card menu's entry points and the
 * selection are panel.ts `useNavTree`'s.
 *
 * @jsxImportSource solid-js
 */
import { createSignal, type JSX, Show } from "solid-js";
import type { CardId, PanelSection, TreeRow } from "@/core";
import { cn } from "@/lib/cn";
import {
  summaryBadge,
  summaryBadgeTone,
  TREE_CONTROL_ICON,
  treeChevron,
  treeChevronSpace,
  treeList,
  treeRowMenu,
} from "@/shell-common/classes";
import { NAV_TREE_IDS } from "@/shell-common/tree";
import { KeyedFor } from "./dom";
import { useNavTree } from "./panel";
import type { SolidShell } from "./shell";
import { Icon } from "./Icon";

export function NavTree(props: {
  shell: SolidShell;
  section: PanelSection;
  label: string;
  rows: readonly TreeRow[];
  activate: (id: CardId) => void;
}): JSX.Element {
  const { shell } = props;
  const [list, setList] = createSignal<HTMLElement>();
  const tree = useNavTree(
    shell,
    props.section,
    list,
    () => props.rows,
    (id) => {
      props.activate(id);
    },
  );
  const onChevron = (event: MouseEvent, id: CardId) => {
    event.stopPropagation();
    tree.onChevron(id);
  };
  return (
    <div
      id={NAV_TREE_IDS[props.section]}
      ref={setList}
      role="tree"
      aria-label={props.label}
      aria-multiselectable={tree.multiselect ? "true" : undefined}
      class={treeList}
    >
      <KeyedFor each={tree.rows} by={(r) => r.id}>
        {(r) => {
          const id = r().id;
          return (
            <div
              role="treeitem"
              data-tree-id={id}
              aria-level={r().row.level}
              aria-setsize={r().row.setSize}
              aria-posinset={r().row.posInSet}
              aria-expanded={r().expanded}
              aria-current={r().current}
              aria-selected={r().selected}
              title={r().homePath}
              tabindex={r().tabindex}
              style={{ "padding-left": r().indent }}
              class={r().className}
              on:click={(event) => {
                tree.onClick(event, id);
              }}
              on:keydown={(event) => {
                tree.onKeydown(event, id);
              }}
              on:contextmenu={(event) => {
                tree.onContextmenu(event, id);
              }}
              on:focus={() => {
                tree.onFocusRow(id);
              }}
            >
              <Show
                when={r().toggles}
                fallback={<span aria-hidden="true" class={treeChevronSpace} />}
              >
                <span
                  aria-hidden="true"
                  data-tree-chevron=""
                  class={treeChevron}
                  on:click={(event) => {
                    onChevron(event, id);
                  }}
                >
                  <Icon
                    icon={{ name: "chevron-right" }}
                    px={TREE_CONTROL_ICON}
                    iconClass={cn("transition-transform", r().open && "rotate-90")}
                    resolver={shell.iconResolver}
                  />
                </span>
              </Show>
              <Icon
                icon={r().icon}
                px={16}
                iconClass="shrink-0 text-muted-foreground"
                resolver={shell.iconResolver}
              />
              <span class={cn("min-w-0 flex-1 truncate", r().inBin && "text-muted-foreground")}>
                {r().title}
                <Show when={r().inBin}>
                  {(inBin) => <span class="ml-1.5 text-xs leading-4">· {inBin()}</span>}
                </Show>
              </span>
              <Show when={r().badge}>
                {(shown) => (
                  <span
                    data-summary-badge=""
                    title={shown().text}
                    class={cn(summaryBadge, summaryBadgeTone[shown().tone])}
                  >
                    {shown().text}
                  </span>
                )}
              </Show>
              <span
                aria-hidden="true"
                tabindex="-1"
                data-row-menu=""
                class={treeRowMenu}
                on:click={(event) => {
                  tree.onDots(event, id);
                }}
              >
                <Icon
                  icon={{ name: "ellipsis-vertical" }}
                  px={TREE_CONTROL_ICON}
                  resolver={shell.iconResolver}
                />
              </span>
            </div>
          );
        }}
      </KeyedFor>
    </div>
  );
}
