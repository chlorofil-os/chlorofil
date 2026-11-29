/**
 * The navigation panel's contents (spec 05-shell §2.3), as the React shell's `PanelContent`: a
 * `<nav>` named `workspaceNav` with the workspace header (the root's title opening the workspace
 * menu), Hide ("Keep panel open" during a peek), "Jump to…" (`ui.switcher.open`), then the Pinned
 * and Recent sections (hidden while empty) and Cards, each a collapsible tree. Choosing a row is
 * the panel controller's `activate`, a zoom through the stage controller's `navigate`. Cards
 * follows the registered types too (leaf types are no rows).
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX, Show } from "solid-js";
import {
  type CardId,
  type PanelView,
  selectPinnedRows,
  selectRecentRows,
  selectVisibleTreeRows,
} from "@/core";
import { useWorkspace } from "@/bindings/solid";
import { cn } from "@/lib/cn";
import { modKeyHint, modKeyShortcut } from "@/lib/dom";
import { focusRing, scrollArea } from "@/shell-common/classes";
import { callUi } from "@/shell-common/controller";
import { jumpLabel } from "@/shell-common/strings";
import { cardTypesAccessor } from "./reactive";
import type { SolidShell } from "./shell";
import { Icon } from "./Icon";
import { IconButton } from "./IconButton";
import { NavSection } from "./NavSection";
import { NavTree } from "./NavTree";
import { WorkspaceMenu } from "./WorkspaceMenu";

const JUMP_CLASS = cn(
  "flex w-full items-center gap-2 rounded-sm border border-border bg-background px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:border-input hover:text-foreground",
  focusRing,
);

export function NavContent(props: { shell: SolidShell; view: PanelView }): JSX.Element {
  const { shell } = props;
  const { context, panel, stage } = shell;
  const { strings } = context.config;
  const { store } = context;
  const tree = useWorkspace(store, (state) => state.tree);
  const expandedRows = useWorkspace(store, (state) => state.ui.expandedRows);
  const pinned = useWorkspace(store, selectPinnedRows);
  const recent = useWorkspace(store, selectRecentRows);
  const collapsed = useWorkspace(store, (state) => state.ui.collapsedSections);
  const revision = cardTypesAccessor();
  const cards = createMemo(() => {
    revision();
    return selectVisibleTreeRows(tree(), expandedRows());
  });
  const isCollapsed = (section: "pinned" | "recent" | "cards") =>
    collapsed()?.includes(section) ?? false;
  const activate = (id: CardId) => {
    panel.activate(id, (to) => stage.navigate(to));
  };
  const jump = () => void callUi(context, "ui.switcher.open");
  return (
    <nav aria-label={strings.workspaceNav} class="flex min-h-0 flex-1 flex-col">
      <div class="flex shrink-0 items-center gap-1 px-2 pt-2">
        <WorkspaceMenu shell={shell} header />
        <Show
          when={props.view.peek}
          fallback={
            <IconButton
              icon="panel-left-close"
              label={strings.hidePanel}
              resolver={shell.iconResolver}
              onPress={() => {
                panel.toggle(false);
              }}
            />
          }
        >
          <IconButton
            icon="panel-left-open"
            label={strings.keepPanelOpen}
            resolver={shell.iconResolver}
            onPress={() => {
              panel.toggle(true);
            }}
          />
        </Show>
      </div>
      <div class="shrink-0 px-2 py-2">
        <button
          type="button"
          aria-label={jumpLabel(strings)}
          aria-keyshortcuts={modKeyShortcut("K")}
          class={JUMP_CLASS}
          on:click={jump}
        >
          <Icon
            icon={{ name: "search" }}
            px={14}
            iconClass="shrink-0"
            resolver={shell.iconResolver}
          />
          <span class="min-w-0 flex-1 truncate text-left">{strings.jumpShort}</span>
          <kbd aria-hidden="true" class="shrink-0 font-sans text-xs">
            {modKeyHint("K")}
          </kbd>
        </button>
      </div>
      <div class={cn("min-h-0 flex-1 overflow-y-auto mr-2 px-1 pb-2", scrollArea)}>
        <Show when={pinned().length > 0}>
          <NavSection
            shell={shell}
            section="pinned"
            title={strings.pinnedSection}
            collapsed={isCollapsed("pinned")}
          >
            <NavTree
              shell={shell}
              section="pinned"
              label={strings.pinnedSection}
              rows={pinned()}
              activate={activate}
            />
          </NavSection>
        </Show>
        <Show when={recent().length > 0}>
          <NavSection
            shell={shell}
            section="recent"
            title={strings.recentSection}
            collapsed={isCollapsed("recent")}
          >
            <NavTree
              shell={shell}
              section="recent"
              label={strings.recentSection}
              rows={recent()}
              activate={activate}
            />
          </NavSection>
        </Show>
        <NavSection
          shell={shell}
          section="cards"
          title={strings.cardsSection}
          collapsed={isCollapsed("cards")}
        >
          <NavTree
            shell={shell}
            section="cards"
            label={strings.cardsSection}
            rows={cards()}
            activate={activate}
          />
        </NavSection>
      </div>
    </nav>
  );
}
