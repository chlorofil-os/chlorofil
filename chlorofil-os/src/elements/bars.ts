/**
 * The bar controls of the Web Components shell (spec 05-shell §1.2, §2.2): the breadcrumb, the
 * workspace menu `[⋯]`, the `classic` top bar's workspace actions and the storage banner (save
 * failure, size warning), in vanilla DOM on core. Placed by the workspace in the stage card's title
 * bar (layout `cards`) or the top bar (`classic`).
 */
import {
  ASSISTANT_TYPE,
  type CardNode,
  type CommandRegistry,
  type JsonObject,
  type LayoutOptions,
  type PageHolds,
  type PanelState,
  selectChildren,
  selectCurrentPath,
  selectOversize,
  selectShellLayout,
  selectSyncStatus,
  selectThemeMode,
  watch,
  type WorkspacesStore,
  type WorkspaceStore,
} from "@/core";
import { cn } from "@/lib/cn";
import { modKeyShortcut } from "@/lib/dom";
import type { ZoomTo } from "@/shell-common/cardDrag";
import type { DialogController } from "@/shell-common/dialogController";
import type { DragController } from "@/shell-common/dragController";
import {
  crumb as crumbClass,
  crumbCurrent,
  crumbForward,
  crumbList,
  crumbNav,
  crumbMore,
  crumbSeparator,
  focusRing,
  hoverSurface,
  menuAnchored,
  menuFitBelow,
  menuGroupLabel,
  menuNote,
  menuPopup,
  menuSeparator,
  menuSyncStatus,
  pageHoldBanner,
  saveFailureBanner,
  sizeWarningBanner,
  syncStatusLine,
  workspaceMenuGrid,
  workspaceMenuNextColumn,
  workspaceMenuWidth,
} from "@/shell-common/classes";
import {
  crumbBase,
  crumbItems,
  crumbsOverflow,
  type CrumbTrail,
  forwardTrail,
  watchCrumbSpace,
} from "@/shell-common/breadcrumb";
import { typeIconRef } from "@/shell-common/icons";
import {
  fill,
  jumpLabel,
  type ShellConfig,
  storageBanner,
  syncStatusText,
} from "@/shell-common/strings";
import { ASSISTANT_OPEN, toolReason } from "@/shell-common/controls";
import { pageHoldText } from "@/shell-common/pageHold";
import { anchorMenu, captureExit, finishExits, focusMenuItemAt } from "@/shell-common/overlays";
import {
  SYNC_STATUS_ICONS,
  type WorkspaceMenuGroup,
  assistantDocked,
  workspaceMenuColumns,
  workspaceMenuGroups,
} from "@/shell-common/workspaceMenu";
import { syncStatusView } from "@/shell-common/workspaceMenuEntries";
import { dialogId } from "@/shell-common/dialog";
import {
  type Attrs,
  FOCUS_KEY_ATTR,
  h,
  iconButton,
  iconElement,
  type IconResolver,
  keepFocus,
  placed,
  setAttrs,
} from "@/shell-common/dom";
import { itemElement, openListMenu, openOnArrows } from "./menu";
import { dropOnCrumb } from "./drag";
import type { Part } from "./panel";

/** What the bar controls work with. */
interface BarSources {
  readonly store: WorkspaceStore;
  readonly registry: CommandRegistry;
  readonly panel: PanelState;
  readonly layout: LayoutOptions;
  readonly config: ShellConfig;
  readonly iconResolver: IconResolver | undefined;
  /** The workspace's drag state: crumbs are drop targets (spec 03-views §4). */
  readonly drag: DragController;
  /** A crumb focuses its card as a zoom (`update`: dragReturn.ts `ZoomTo`). */
  readonly navigate: ZoomTo;
  /**
   * The root store, and "Manage workspaces…" (`create`: with the new workspace's title field, "New
   * workspace…").
   */
  readonly workspaces: {
    readonly root: WorkspacesStore;
    readonly manage: (create: boolean) => void;
  };
  readonly shell: { readonly dialogs: Pick<DialogController, "showConflicts"> };
}

const call = (registry: CommandRegistry, tool: string, args: JsonObject = {}) =>
  void registry.callTool(tool, args, "ui");

/** The save and sync status (spec 06-persistence-sync §1.1): its icon and text. */
function syncStatusParts({
  store,
  config,
  iconResolver,
}: Pick<BarSources, "store" | "config" | "iconResolver">): [Element, string] {
  const sync = selectSyncStatus(store.getState());
  const alert = sync.state === "error" || sync.state === "conflict";
  const icon = { name: SYNC_STATUS_ICONS[sync.state] };
  return [
    iconElement(icon, iconResolver, 14, alert ? "text-primary" : ""),
    syncStatusText(config.strings, sync),
  ];
}

/**
 * The card path (spec 05-shell §2.2): ancestors as buttons, the current card as plain text
 * (`aria-current="page"`). Every separator is a crumb menu of the preceding card's children (a
 * sibling switcher for the level after it, the one on the path checked); above 5 items the middle
 * folds into "…" (shell-common/breadcrumb.ts), a menu of the hidden ancestors. Never wraps: crumbs
 * truncate to min(text, 3rem), then fold one more ancestor into the "…" at a time, re-fitted from
 * the 5-item collapse when the space around the path changes. Every crumb, the current one
 * included, is a drop target that appends the dropped card to that card, ringed while it would
 * (spec 03-views §4); every crumb but the current one is spring-loaded: a card drag resting on it
 * zooms there (decision 192). With `chrome.crumbTrail`, the forward trail (decision 186) after the
 * current card as dimmed crumbs, this part's own. The browser's own context menu stays (spec
 * 05-shell §3).
 */
export function breadcrumb({ store, config, iconResolver, drag, navigate }: BarSources): Part {
  const { strings } = config;
  const list = h("ol", { class: crumbList });
  const nav = h(
    "nav",
    { "aria-label": strings.cardPath, "data-native-menu": "", class: crumbNav },
    list,
  );
  let folded = 0;
  const trail: CrumbTrail = { end: null };
  const drops: (() => void)[] = [];
  const target = (el: HTMLElement, id: string, focusId: string) => {
    drops.push(dropOnCrumb(drag, el, id, focusId, navigate));
  };
  /** The separator before the item whose first path index is `at`: the menu of path[at - 1]. */
  const separator = (path: readonly CardNode[], at: number) => {
    const owner = path[at - 1];
    const onPath = path[at];
    if (!owner || !onPath) return null;
    const label = fill(strings.cardsIn, { title: owner.title });
    const button = h(
      "button",
      {
        type: "button",
        "aria-label": label,
        title: label,
        "aria-haspopup": "menu",
        "aria-expanded": "false",
        [FOCUS_KEY_ATTR]: `in:${owner.id}`,
        class: crumbSeparator,
      },
      iconElement({ name: "chevron-right" }, iconResolver, 12),
    );
    const open = (focusLast: boolean) => {
      const children = selectChildren(store.getState().tree, owner.id);
      const items = children.map((child) => ({
        label: child.title,
        icon: typeIconRef(child),
        current: child.id === onPath.id,
        onSelect: () => navigate(child.id),
      }));
      openListMenu(button, label, items, iconResolver, { align: "start", focusLast });
    };
    button.addEventListener("click", () => open(false));
    openOnArrows(button, open);
    return button;
  };
  const draw = (path: readonly CardNode[]) => {
    for (const off of drops.splice(0)) off();
    const current = path.at(-1);
    if (!current) {
      list.replaceChildren();
      return;
    }
    const forward = config.chrome.crumbTrail
      ? forwardTrail(trail, store.getState().tree, current.id)
      : [];
    const full = [...path, ...forward];
    const base = crumbBase(path.length);
    const items = crumbItems(path, base - Math.min(folded, base)).map((item) => {
      const li = h("li", {
        class: cn("flex min-w-0 items-center", item.kind === "more" ? "shrink-0" : "shrink-[4]"),
      });
      li.append(separator(full, item.at) ?? "");
      if (item.kind === "more") {
        const more = h(
          "button",
          {
            type: "button",
            "aria-label": strings.showHiddenPath,
            title: strings.showHiddenPath,
            "aria-haspopup": "menu",
            "aria-expanded": "false",
            [FOCUS_KEY_ATTR]: "more",
            class: crumbMore,
          },
          "…",
        );
        const open = (focusLast: boolean) =>
          openListMenu(
            more,
            strings.hiddenPath,
            item.hidden.map((crumb) => ({
              label: crumb.title,
              onSelect: () => navigate(crumb.id),
            })),
            iconResolver,
            { align: "start", focusLast },
          );
        more.addEventListener("click", () => open(false));
        openOnArrows(more, open);
        li.append(more);
        return li;
      }
      const crumb = h(
        "button",
        {
          type: "button",
          "data-crumb": "",
          [FOCUS_KEY_ATTR]: item.crumb.id,
          title: item.crumb.title,
          class: crumbClass,
        },
        item.crumb.title,
      );
      const id = item.crumb.id;
      crumb.addEventListener("click", () => navigate(id));
      target(crumb, id, current.id);
      li.append(crumb);
      return li;
    });
    const last = h("li", { class: "flex min-w-0 shrink items-center" });
    last.append(separator(full, path.length - 1) ?? "");
    const here = h(
      "span",
      {
        "aria-current": "page",
        title: current.title,
        class: crumbCurrent,
      },
      current.title,
    );
    target(here, current.id, current.id);
    last.append(here);
    const next = forward.map((node, i) => {
      const li = h("li", { class: "flex min-w-0 shrink-[8] items-center" });
      const crumb = h(
        "button",
        { type: "button", title: node.title, [FOCUS_KEY_ATTR]: node.id, class: crumbForward },
        node.title,
      );
      crumb.addEventListener("click", () => navigate(node.id));
      target(crumb, node.id, current.id);
      li.append(separator(full, path.length + i) ?? "", crumb);
      return li;
    });
    list.replaceChildren(...items, last, ...next);
  };
  /** Draws, then folds one more ancestor at a time while the row overflows (spec 05-shell §2.2). */
  const fit = () => {
    const path = selectCurrentPath(store.getState());
    draw(path);
    const base = crumbBase(path.length);
    while (folded < base && nav.isConnected && crumbsOverflow(list)) {
      folded += 1;
      draw(path);
    }
    if (nav.isConnected) crumbsOverflow(list);
  };
  const refit = () => {
    folded = 0;
    keepFocus(list, fit);
  };
  refit();
  let stopSpace = (): void => undefined;
  let watched: Element | null = null;
  const placed = new ResizeObserver(() => {
    if (nav.parentElement === watched) return;
    watched = nav.parentElement;
    stopSpace();
    stopSpace = watched ? watchCrumbSpace(nav, refit) : () => undefined;
    refit();
  });
  placed.observe(nav);
  const offPath = watch(store, selectCurrentPath, refit);
  const offTree = config.chrome.crumbTrail
    ? watch(store, (state) => state.tree, refit)
    : () => undefined;
  return {
    element: nav,
    dispose: () => {
      offPath();
      offTree();
      placed.disconnect();
      stopSpace();
      for (const off of drops.splice(0)) off();
    },
  };
}

/**
 * The workspace menu `[⋯]` (spec 05-shell §1.2), or with `header` the navigation panel's workspace
 * header that opens the same menu under it (spec 05-shell §2.3): a menu button and its popup
 * (`role="menu"`) drawn from shell-common's model (`workspaceMenuGroups`) as the React shell's:
 * icons, Ctrl/Cmd hints, radio items (`menuitemradio`) checked at the right end, groups in
 * shell-common's two columns with a rule between groups, and the save status as a non-focusable
 * line under both columns (the popup's `aria-describedby`, following the status while open). A
 * manual popover anchored under the button (decision 184), as tall as the room below it allows
 * (`menuFitBelow`), scrolling only beyond that; it fades in and leaves an exit copy that fades out.
 * ↑/↓, Home and End move between items, and a pointer move focuses the item under it (focus is the
 * one highlight); Escape and Tab close it (Escape is consumed, so the shell does not also zoom out,
 * spec 05-shell §2.4); a press outside closes it.
 */
export function workspaceMenu(sources: BarSources, { header = false } = {}): Part {
  const { store, registry, panel, layout, workspaces, iconResolver } = sources;
  const { strings } = sources.config;
  const statusId = dialogId("workspace-status");
  const popupId = dialogId("workspace-menu");
  const popup = h("div", {
    id: popupId,
    role: "menu",
    "aria-label": strings.workspaceMenu,
    "aria-describedby": statusId,
    popover: "manual",
    "data-menu-popup": "",
    class: cn(
      menuPopup,
      menuAnchored(header ? "start" : "end"),
      menuFitBelow,
      "w-max",
      workspaceMenuWidth,
    ),
  });
  let release = (): void => undefined;
  const onToggle = () => {
    if (popup.isConnected) closeMenu(true);
    else openMenu(false);
  };
  const toggle = header
    ? headerTrigger(sources, onToggle)
    : {
        element: iconButton(
          {
            icon: "ellipsis",
            label: strings.workspaceMenu,
            attrs: {
              "aria-haspopup": "menu",
              "aria-expanded": "false",
              "data-workspace-menu-button": "",
            },
            onClick: onToggle,
          },
          iconResolver,
        ).element,
        dispose: () => undefined,
      };
  const items = () => [...popup.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  const closeMenu = (refocus: boolean) => {
    if (!popup.isConnected) return;
    const play = captureExit(popup, true);
    if (popup.matches(":popover-open")) popup.hidePopover();
    popup.remove();
    release();
    play?.();
    toggle.element.setAttribute("aria-expanded", "false");
    toggle.element.removeAttribute("aria-controls");
    if (refocus) toggle.element.focus();
  };
  const status = h("div", { id: statusId, class: menuSyncStatus });
  const drawStatus = () => {
    status.replaceChildren(...syncStatusParts(sources));
  };
  const groups = () => {
    const state = store.getState();
    const root = workspaces.root.getState();
    return workspaceMenuGroups({
      registry,
      strings,
      theme: state.ui.theme,
      layout: selectShellLayout(state, layout),
      layoutOptions: layout,
      panelOpen: panel.get().open,
      assistantOpen: assistantDocked(state, ASSISTANT_TYPE),
      tree: () => store.getState().tree,
      workspaces: {
        directory: root.directory,
        active: root.active,
        manage: workspaces.manage,
        tenants: root.tenants,
        activeTenant: root.activeTenant,
        me: root.me,
      },
    });
  };
  const openMenu = (focusLast: boolean) => {
    const columns = workspaceMenuColumns(groups(), (group) => group.key).map((column, i) =>
      h(
        "div",
        { role: "none", class: cn("min-w-0", i > 0 && workspaceMenuNextColumn) },
        ...column.flatMap((group, at) => [
          at > 0 ? h("div", { role: "separator", class: menuSeparator }) : null,
          groupBox(group),
        ]),
      ),
    );
    drawStatus();
    popup.replaceChildren(
      h("div", { role: "none", class: workspaceMenuGrid }, ...columns),
      h("div", { role: "separator", class: menuSeparator }),
      h("div", { role: "presentation", class: menuNote }, status),
    );
    finishExits();
    wrapper.append(popup);
    release = anchorMenu(popup, toggle.element);
    popup.showPopover();
    toggle.element.setAttribute("aria-expanded", "true");
    toggle.element.setAttribute("aria-controls", popupId);
    items()
      .at(focusLast ? -1 : 0)
      ?.focus();
  };
  openOnArrows(toggle.element, openMenu);
  const groupBox = (group: WorkspaceMenuGroup) => {
    const box = h(
      "div",
      { role: "group", "aria-label": group.label },
      h("div", { role: "presentation", class: menuGroupLabel }, group.label),
    );
    for (const item of group.items) {
      const button = itemElement(
        {
          kind: "item",
          key: item.key,
          label: item.label,
          ...(item.icon ? { icon: item.icon } : {}),
          ...(item.checked === undefined
            ? {}
            : {
                role: item.checkbox ? "menuitemcheckbox" : "menuitemradio",
                checked: item.checked,
              }),
          ...(item.modKey ? { modKey: item.modKey } : {}),
          disabledReason: item.disabledReason,
          onSelect: item.onSelect,
        },
        iconResolver,
      );
      button.addEventListener("click", () => {
        if (item.disabledReason !== null) return;
        closeMenu(true);
        item.onSelect();
      });
      box.append(button);
    }
    return box;
  };
  popup.addEventListener("pointermove", (event) => focusMenuItemAt(event.target));
  popup.addEventListener("keydown", (event) => {
    const all = items();
    const at = all.findIndex((item) => item === event.target);
    const move = (index: number) => all[(index + all.length) % all.length]?.focus();
    if (event.key === "ArrowDown") move(at + 1);
    else if (event.key === "ArrowUp") move(at - 1);
    else if (event.key === "Home") move(0);
    else if (event.key === "End") move(all.length - 1);
    else if (event.key === "Escape") closeMenu(true);
    else if (event.key === "Tab") {
      closeMenu(false);
      return;
    } else return;
    event.preventDefault();
    event.stopPropagation();
  });
  const wrapper = h(
    "div",
    { class: header ? "flex min-w-0 flex-1" : "relative shrink-0" },
    toggle.element,
  );
  const onPointerDown = (event: PointerEvent) => {
    if (popup.isConnected && !event.composedPath().includes(wrapper)) closeMenu(false);
  };
  document.addEventListener("pointerdown", onPointerDown, true);
  const offStatus = watch(store, selectSyncStatus, () => {
    if (popup.isConnected) drawStatus();
  });
  return {
    element: wrapper,
    dispose: () => {
      offStatus();
      toggle.dispose();
      document.removeEventListener("pointerdown", onPointerDown, true);
    },
  };
}

/**
 * The navigation panel's workspace header (spec 05-shell §2.3): the root card's title as the menu
 * button of the workspace menu, named "Workspace menu: <title>", with `ChevronsUpDown`; follows the
 * title.
 */
function headerTrigger(
  { store, config, iconResolver }: BarSources,
  onClick: () => void,
): { readonly element: HTMLButtonElement; readonly dispose: () => void } {
  const title = h("span", { class: "min-w-0 truncate" });
  const element = h(
    "button",
    {
      type: "button",
      "aria-haspopup": "menu",
      "aria-expanded": "false",
      "data-workspace-header": "",
      class: cn(
        "flex min-w-0 flex-1 items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-sm font-semibold text-foreground transition-colors",
        hoverSurface,
        focusRing,
      ),
    },
    title,
    iconElement({ name: "chevrons-up-down" }, iconResolver, 14, "text-muted-foreground"),
  );
  element.addEventListener("click", onClick);
  const draw = (root: string) => {
    title.textContent = root;
    setAttrs(element, {
      "aria-label": fill(config.strings.workspaceMenuOf, { title: root }),
      title: root,
    });
  };
  draw(store.getState().tree.title);
  return { element, dispose: watch(store, (state) => state.tree.title, draw) };
}

/**
 * The workspace actions of the `classic` top bar (spec 05-shell §1.2), as the React shell's: Jump
 * to card (`Search`), Theme (names and shows the theme it switches to), Export, Import, the save
 * and sync status (spec 06-persistence-sync §1.1, text only) and Assistant while
 * `ui.assistant.open` is offered; each action disabled with its tool's reason while it is refused.
 * A `display: contents` box, so the items sit in the bar's own row.
 */
export function topBarActions({ store, registry, config, iconResolver, shell }: BarSources): Part {
  const { strings } = config;
  const reason = (tool: string, args: JsonObject = {}) => toolReason(registry, strings, tool, args);
  const action = (icon: string, label: string, tool: string, attrs = {}) =>
    iconButton(
      {
        icon,
        label,
        className: "shrink-0",
        attrs,
        onClick: () => call(registry, tool),
      },
      iconResolver,
    );
  const jump = action("search", jumpLabel(strings), "ui.switcher.open", {
    "aria-keyshortcuts": modKeyShortcut("K"),
    "data-top-bar-action": "jump",
  });
  const nextTheme = () => (selectThemeMode(store.getState()) === "dark" ? "light" : "dark");
  const theme = iconButton(
    {
      icon: "sun",
      label: strings.switchToLight,
      className: "shrink-0",
      attrs: { "data-top-bar-action": "theme" },
      onClick: () => call(registry, "ui.theme.set", { mode: nextTheme() }),
    },
    iconResolver,
  );
  const exporter = action("download", strings.exportLabel, "workspace.export", {
    "data-top-bar-action": "export",
  });
  const importer = action("upload", strings.importLabelShort, "workspace.import", {
    "data-top-bar-action": "import",
  });
  const assistant = action("sparkles", strings.assistant, ASSISTANT_OPEN, {
    "data-top-bar-action": "assistant",
  });
  const statusLine = h("div", {
    "data-sync-indicator": "",
    class: cn(syncStatusLine, "shrink-0 gap-1.5"),
  });
  const statusButton = h("button", {
    type: "button",
    "data-sync-indicator": "",
    class: cn(syncStatusLine, "shrink-0 gap-1.5 rounded-sm px-1.5 py-1", hoverSurface, focusRing),
  });
  statusButton.addEventListener("click", shell.dialogs.showConflicts);
  const conflicts = placed(statusButton);
  const saved = placed(statusLine);
  let shownTheme = "";
  let shownStatus: unknown;
  const draw = () => {
    const state = store.getState();
    const next = nextTheme();
    if (next !== shownTheme) {
      shownTheme = next;
      theme.setLabel(
        next === "light" ? strings.switchToLight : strings.switchToDark,
        next === "light" ? "sun" : "moon",
      );
    }
    theme.setReason(reason("ui.theme.set", { mode: next }));
    exporter.setReason(reason("workspace.export"));
    importer.setReason(reason("workspace.import"));
    const offered = registry.listTools("ui").some((t) => t.name === ASSISTANT_OPEN);
    assistant.element.hidden = !offered;
    if (offered) assistant.setReason(reason(ASSISTANT_OPEN));
    const sync = selectSyncStatus(state);
    if (sync === shownStatus) return;
    shownStatus = sync;
    const { text, icon, alert } = syncStatusView(strings, sync);
    const conflicted = sync.state === "conflict";
    (conflicted ? statusButton : statusLine).replaceChildren(
      iconElement(icon, iconResolver, 14, alert ? "text-primary" : ""),
      text,
    );
    conflicts.show(conflicted);
    saved.show(!conflicted);
  };
  draw();
  const offStore = store.subscribe(draw);
  const offTools = registry.onListChanged(draw);
  return {
    element: h(
      "div",
      { class: "contents" },
      jump.element,
      theme.element,
      exporter.element,
      importer.element,
      saved.node(),
      conflicts.node(),
      assistant.element,
    ),
    dispose: () => {
      offStore();
      offTools();
    },
  };
}

/**
 * The storage banner's lines, each in the tree only while it shows, directly under the bar above
 * them (the stage card's `banner` slot, or the top bar).
 */
interface BannerPart extends Pick<Part, "dispose"> {
  readonly nodes: () => Node[];
}

/** One line of the banner: `draw` shows `text`, or nothing for "". */
function bannerLine(attrs: Attrs, className: string) {
  const element = h("div", { slot: "banner", ...attrs, class: cn("shrink-0", className) });
  const { node, show } = placed(element);
  const draw = (text: string) => {
    element.textContent = text;
    show(text !== "");
  };
  return { node, draw };
}

/**
 * The storage banner (spec 06-persistence-sync §1.1, 05-shell §10), one at a time: "Not saved"
 * (`role="alert"`) while the save status is `error`, else (`role="status"`) the failed device cache
 * write (decision 268) or the persisted size warning while the serialised workspace is over 4MB.
 * Not dismissable. Under it the page-hold indicator (spec 05-shell §1.5): the newest hold's reason
 * while `holds` has any.
 */
export function saveBanner({ store, config }: BarSources, holds: PageHolds): BannerPart {
  const failure = bannerLine({ role: "alert" }, saveFailureBanner);
  const size = bannerLine({ role: "status" }, sizeWarningBanner);
  const held = bannerLine({ role: "status", "data-page-hold": "" }, pageHoldBanner);
  const drawHeld = () => held.draw(pageHoldText(config.strings, holds.get()));
  drawHeld();
  const offHolds = holds.subscribe(drawHeld);
  const draw = () => {
    const state = store.getState();
    const banner = storageBanner(config.strings, selectSyncStatus(state), selectOversize(state));
    failure.draw(banner?.kind === "error" ? banner.text : "");
    size.draw(banner && banner.kind !== "error" ? banner.text : "");
  };
  draw();
  const offStatus = watch(store, selectSyncStatus, draw);
  const offSize = watch(store, selectOversize, draw);
  return {
    nodes: () => [failure, size, held].map((line) => line.node()),
    dispose: () => {
      offStatus();
      offSize();
      offHolds();
    },
  };
}
