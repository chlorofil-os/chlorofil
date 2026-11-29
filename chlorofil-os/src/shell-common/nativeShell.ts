/**
 * The model of a native shell (decision 222, phases F3, F5; decision 240): what the Vue and Svelte
 * shells' components render from, built once per boot from the framework-free parts every shell
 * shares. The shell context of the controllers (store, registry, layout option, wording), the
 * controllers a shell renders (stage, navigation panel, dock, announcements, toasts, tile resize,
 * the card menu, the card actions, the quick switcher, the dialog queue, drag and drop, the
 * notification inbox), the keyboard shortcuts' controller (spec 05-shell §2.6, §6.2: the window's
 * key controller) and the shell tools' controller, which registers the `ui.*`, export, import,
 * file and share tools while it runs; the bridges its card views get (app frames, assistant,
 * activity, blobs, page holds, icons, `onError`), what its dialogs talk to (the share API at L4,
 * the notifications API while the backend offers one, the Manage workspaces dialog's state) and
 * `start`, which attaches the rest to the mounted workspace root: persistence, the save-failure
 * mark, theme and hash sync (`#/settings/channels` opens the Notifications settings), the inbound
 * and outbound events, the tooltip layer, the assistant offer and, when the active workspace's
 * backend capabilities arrive late or another workspace becomes active, the inbox's recheck and
 * `capsVersion` bumped, which starts the shell tools again with the offers read anew (as the
 * React shell's `useBackendCapsVersion`, decision 129); late capabilities also start the hash sync
 * again, so share links are redeemed once sharing is on. The capabilities followed are the active
 * workspace's own (each has its own client), so a workspace opened after boot turns its features
 * on too. The one framework-specific part is `flush`: the framework's "rendered" promise (Vue's
 * `nextTick`, Svelte's `tick`). No shell rules here: those are shell-common's and core's.
 */
import {
  ASSISTANT_TYPE,
  type CardId,
  type CardNode,
  DEFAULT_LAYOUT_OPTIONS,
  type Disposable,
  type ErrorInfo,
  type IconRef,
  type JsonObject,
  type LayoutOptions,
  type PageHolds,
  type Value,
  createValue,
} from "@/core";
import type { AssistantBridge, AssistantSource } from "@/core/assistant/provider";
import { type AppHostOptions, createAppBridges } from "@/core/browser/appBridge";
import { blobAccessFor } from "@/core/browser/blobs";
import { onNotificationOpen } from "@/core/browser/push";
import type { BackendServices, NotificationsApi } from "@/core/browser/services";
import type { ShareApi } from "@/core/browser/shareClient";
import { downloadFile, pickFile, pickTextFile } from "@/core/browser/download";
import { copyText, createHashSync, deepLinkFor, shareLinkFor } from "@/core/browser/history";
import { connectPanelViewport, isWideViewport } from "@/core/browser/panel";
import { createInboundEvents } from "@/core/browser/inbound";
import { createOutboundEvents } from "@/core/browser/outbound";
import { createPersistence, type Persistence } from "@/core/browser/storage";
import { createThemeSync } from "@/core/browser/theme";
import { activityFeed } from "./activity";
import { type AnnounceController, createAnnounceController } from "./announceController";
import { offerAssistant } from "./assistantOffer";
import type { Boot } from "./boot";
import {
  type CardActionsController,
  type CardActionsPage,
  createCardActionsController,
} from "./cardActionsController";
import { quietThemeChange } from "./classes";
import type { ShellContext, Stop } from "./controller";
import { openRefusal, toolReason } from "./controls";
import {
  cardActionDialogs,
  createDialogController,
  type DialogController,
  shellToolDialogs,
} from "./dialogController";
import { createDockController, type DockController } from "./dockController";
import { focusDock, focusStageTile } from "./dockFocus";
import { iconElement, type IconResolver } from "./dom";
import { createDragController, type DragController } from "./dragController";
import { createInboxController, type InboxController } from "./inboxController";
import { createKeysController, type KeyController } from "./keyController";
import { type CardMenuController, createCardMenuController } from "./menuController";
import { createPanelController, type PanelController } from "./panelController";
import { revealItem } from "./reveal";
import { createShellToolsController, type ShellToolsController } from "./shellToolsController";
import { createStageController, type StageController } from "./stageController";
import { focusStageHeading, tileSelector } from "./stageHeading";
import { appHostWords, type ShellOptions, setShellLocale, shellConfigOf } from "./strings";
import { createSwitcherController, type SwitcherController } from "./switcherController";
import { markSaveFailed } from "./syncStatus";
import { createTileResizeController, type TileResizeController } from "./tileResizeController";
import { createToastController, type ToastController } from "./toastController";
import { installTooltips } from "./tooltips";
import { followWatches } from "./watches";
import { activeShare, hashWorkspaces, workspaceAppInbox } from "./workspaces";
import type { WatchesApi } from "@/core/browser/services";
import { nothingFocused } from "@/lib/dom";

/** The shell options a native shell renders with, besides the boot's. */
export interface NativeShellOptions extends ShellOptions, AppHostOptions {
  /** Where assistant cards get their model provider (spec 08-assistant §5). */
  readonly assistant: AssistantSource;
  /** The mount's page holds (spec 05-shell §1.5). */
  readonly holds: PageHolds;
  /**
   * SVG markup for an icon name (spec 09-architecture §5), as the Web Components shell's
   * `iconResolver`: a native shell bundles no icon library; a name it does not resolve shows a
   * glyph.
   */
  readonly iconResolver?: IconResolver | undefined;
}

/** What card views get from the shell besides their layouts and child icons (`ContextHost`). */
export interface ViewBridges {
  readonly app: ReturnType<typeof createAppBridges>;
  readonly assistant: AssistantBridge;
  readonly activity: ReturnType<typeof activityFeed>;
  readonly blobs?: ReturnType<typeof blobAccessFor>;
  readonly hold: PageHolds["hold"];
  readonly mountIcon: (el: HTMLElement, icon: IconRef, px: number) => Disposable;
  readonly onViewError?: (error: unknown, info: ErrorInfo) => void;
}

/** What "New workspace…" and "Manage workspaces…" open (decision 108); null = closed. */
export type ManageWorkspaces = "list" | "create" | null;

/** A mounted native shell's model. */
export interface NativeShell {
  readonly context: ShellContext;
  readonly stage: StageController;
  /** The navigation panel (spec 05-shell §2.3). */
  readonly panel: PanelController;
  /** The side dock (spec 05-shell §1.4): the docked card, its width, beside or over the stage. */
  readonly dock: DockController;
  /** The bottom dock slot when `options.dock?.bottom` is enabled (decision 239). */
  readonly bottomDock: DockController | null;
  readonly announcer: AnnounceController;
  readonly toasts: ToastController;
  /**
   * The keyboard shortcuts (spec 05-shell §2.6, §6.2): the window's key controller while started.
   */
  readonly keys: KeyController;
  readonly tileResize: TileResizeController;
  /** The open dialogs and the registry's confirmation (shell-common/dialogController.ts). */
  readonly dialogs: DialogController;
  /** The notification inbox and its sheets' tools while the backend offers notifications. */
  readonly inbox: InboxController;
  /** The notifications API the settings sheet talks to (the active workspace's); null without. */
  readonly notifications: () => NotificationsApi | null;
  /**
   * The adapter's share API at L4 (spec 06-persistence-sync §9.3), the active workspace's; null
   * below.
   */
  readonly share: ShareApi | null;
  /** Drag and drop of cards (spec 03-views §4). */
  readonly drag: DragController;
  /** The open card menu (spec 05-shell §3). */
  readonly cardMenu: CardMenuController<HTMLElement>;
  /** What a card's toolbar, tiles, titles and menu ask of the shell (spec 05-shell §4). */
  readonly actions: CardActionsController<HTMLElement>;
  /** The quick switcher and command palette (spec 05-shell §2.7, §7). */
  readonly switcher: SwitcherController;
  /** The tools the shell registers while it is mounted; its snapshot gates the body. */
  readonly shellTools: ShellToolsController;
  /**
   * Changes when the backend's capabilities arrive or change, or another workspace becomes
   * active: the shell tools start again on it, re-reading their offers (share, blobs).
   */
  readonly capsVersion: Value<number>;
  /** The backend's card watches (the card menu's Watch items); absent without a backend. */
  readonly watches: WatchesApi | undefined;
  /** More than one workspace (decision 108): the directory's root store, else null. */
  readonly workspaces: Boot["workspaces"] | null;
  /** The Manage workspaces dialog the workspace menu asks for. */
  readonly manageWorkspaces: Value<ManageWorkspaces>;
  readonly views: ViewBridges;
  readonly iconResolver: IconResolver | undefined;
  /** The trash purge count of the boot (spec 05-shell §4.6). */
  readonly purged: number;
  /** The mount's page holds (spec 05-shell §1.5): the indicator banner reads them. */
  readonly holds: PageHolds;
  /** Settles a listed conflict (spec 06-persistence-sync §7) through the running persistence. */
  readonly resolveConflict: (id: CardId, keep: "mine" | "theirs") => void;
  /**
   * Why the `ui` tool call `tool` with `args` is refused now, in the shell's words; null = allowed.
   */
  readonly reason: (tool: string, args: JsonObject) => string | null;
  /** Why Open on `node` is refused (spec 05-shell §4.8); null = allowed. */
  readonly openWhy: (node: CardNode) => string | null;
  /** Attaches the shell to its mounted workspace root; returns the stop. */
  readonly start: (root: HTMLElement) => Stop;
}

/** The stage card's frame (`<main>`) under `root`, or null before it has rendered. */
const stageFrameIn = (root: HTMLElement | null) =>
  root?.querySelector<HTMLElement>("main[data-chlorofil-card]") ?? null;

/** Focuses the first element matching `selector`; false when there is none. */
function focusFirst(selector: string): boolean {
  const element = document.querySelector<HTMLElement>(selector);
  element?.focus();
  return !!element;
}

/** What a native shell's framework gives its model. */
export interface NativeShellFramework {
  /** Resolves once the framework has rendered the pending state changes (`nextTick`, `tick`). */
  readonly flush: () => Promise<void>;
}

/**
 * A native shell's page for the card actions: tiles under the stage `<main>` (a sibling's icon in
 * an icons layout after a delete), the new card's tile or its icon in its parent's tile, the stage
 * heading. The framework has rendered a change by the next animation frame.
 */
const CARD_ACTIONS_PAGE: CardActionsPage = {
  frame: (run) => void requestAnimationFrame(run),
  focusLost: nothingFocused,
  focusHeading: () => focusStageHeading(),
  focusNeighbour: (id) => {
    const main = stageFrameIn(document.documentElement);
    const tile =
      document.querySelector<HTMLElement>(tileSelector(id)) ??
      main?.querySelector<HTMLElement>(`[data-layout-icons] ${tileSelector(id, "icon")}`);
    tile?.focus();
    return !!tile;
  },
  focusAdded: (id) => focusFirst(`main ${tileSelector(id)}`),
  focusAddedIcon: (id) => focusFirst(`main ${tileSelector(id, "icon")}`),
};

/** An element that can anchor the card menu of `id` when no entry point asked for it. */
function menuAnchorFor(id: CardId) {
  const sel = CSS.escape(id);
  const button = document.querySelector<HTMLElement>(`[data-card-menu-button="${sel}"]`);
  if (button) return { opener: button, trigger: "button" as const };
  const tile = document.querySelector<HTMLElement>(
    `${tileSelector(id, "any")}, [data-tree-id="${sel}"]`,
  );
  return tile ? { opener: tile, trigger: "context" as const } : undefined;
}

/** The developer layout option with its defaults (spec 05-shell §1.2). */
function layoutOf(layout: Partial<LayoutOptions> | undefined): LayoutOptions {
  return {
    default: layout?.default ?? DEFAULT_LAYOUT_OPTIONS.default,
    userCanChange: layout?.userCanChange ?? DEFAULT_LAYOUT_OPTIONS.userCanChange,
  };
}

/**
 * The shell model of a booted workspace. The framework renders a state change in its next flush,
 * so the stage's page applies a zoom's change and waits for `flush` (a caller's change also for
 * one more task, as the React shell does) before the zoom reads the landed element.
 */
export function createNativeShell(
  boot: Boot,
  options: NativeShellOptions,
  { flush }: NativeShellFramework,
): NativeShell {
  const { store, registry } = boot;
  const config = shellConfigOf(
    options.chrome,
    options.strings,
    options.tiles,
    options.locale,
    options.dock,
  );
  setShellLocale(config.locale);
  const { strings } = config;
  const context: ShellContext = { store, registry, layout: layoutOf(options.layout), config };
  let root: HTMLElement | null = null;
  const stage = createStageController(context, {
    page: {
      stage: () => {
        const frame = stageFrameIn(root);
        return frame?.querySelector("[data-stage-body]") ?? frame;
      },
      tile: (id: CardId) => stageFrameIn(root)?.querySelector(tileSelector(id, "any")),
      apply: async (change, { own }) => {
        await change();
        await flush();
        if (!own) await new Promise((resolve) => setTimeout(resolve, 0));
      },
      reveal: (id) => revealItem(() => [document], id),
    },
  });
  const panel = createPanelController(context, {
    wide: isWideViewport(),
    connectViewport: connectPanelViewport,
  });
  const dock = createDockController(context, {
    panel: panel.state,
    focus: {
      intoDock: (id) => focusDock(document, id),
      toTile: (id) =>
        focusStageTile(
          () => stageFrameIn(root)?.querySelector<HTMLElement>(tileSelector(id)) ?? null,
        ),
    },
  });
  const bottomDock = config.dock.bottom
    ? createDockController(context, { panel: panel.state, position: "bottom" })
    : null;
  let actions: CardActionsController<HTMLElement> | null = null;
  const announcer = createAnnounceController(context, {
    purged: boot.purged,
    toolCalled: (call) => actions?.toolCalled(call) ?? false,
    workspaces: boot.workspaces ?? null,
  });
  const toasts = createToastController(context);
  const keys = createKeysController(context, { panel, stage });
  const tileResize = createTileResizeController(context);
  const handle = boot.workspaces;
  const activeServices = () => (handle?.storage.get() ?? boot.storage).workspace.services;
  const blobs = boot.storage.workspace.services
    ? blobAccessFor(() => activeServices()?.blobs)
    : undefined;
  let persistence: Persistence | null = boot.persistence ?? null;
  let shellTools: ShellToolsController | null = null;
  const dialogs = createDialogController(context, {
    remove: (id) => actions?.remove(id),
    runImport: (file, into) => shellTools?.runImport(file, into),
  });
  const inbox = createInboxController(context, {
    source: () => {
      const services = activeServices();
      return services
        ? { notifications: services.notifications, workspaceId: services.workspaceId }
        : null;
    },
    workspaceId: () =>
      handle?.root.getState().active ?? boot.storage.workspace.services?.workspaceId,
    workspaces: handle ?? null,
    dialogs,
    clicks: onNotificationOpen,
    afterOpen: () => requestAnimationFrame(() => focusStageHeading()),
  });
  const notifications = () => {
    const { api } = inbox.snapshot();
    return api ? (activeServices()?.notifications ?? api) : null;
  };
  const drag = createDragController(context);
  const cardMenu = createCardMenuController<HTMLElement>(context, { anchor: menuAnchorFor });
  const ownActions = createCardActionsController<HTMLElement>(context, {
    panel: panel.state,
    stage,
    drag,
    cardMenu,
    announce: announcer.announce,
    page: CARD_ACTIONS_PAGE,
    dialogs: cardActionDialogs(dialogs),
    links: { copy: copyText, deepLink: (id) => deepLinkFor(id) },
  });
  actions = ownActions;
  const watches = boot.storage.workspace.services
    ? followWatches(
        () => activeServices()?.notifications.watches,
        (listener) => handle?.storage.subscribe(() => listener()) ?? (() => undefined),
      )
    : undefined;
  const switcher = createSwitcherController(context, {
    page: {
      frame: (run) => requestAnimationFrame(run),
      focusStage: () => focusStageHeading(),
      focusLost: nothingFocused,
    },
    watches,
    workspaces: handle?.root,
    navigate: stage.navigate,
    requestDelete: ownActions.requestDelete,
    requestEmptyTrash: ownActions.requestEmptyTrash,
    beginRename: ownActions.beginRename,
    useTemplate: ownActions.useTemplate,
  });
  const share = handle ? activeShare(handle) : (boot.storage.workspace.share ?? null);
  const ownTools = createShellToolsController(context, {
    panel: panel.state,
    titles: ownActions,
    switcher,
    cardMenu,
    dialogs: shellToolDialogs(dialogs),
    files: {
      pickImport: () => pickTextFile(".json,application/json"),
      download: downloadFile,
      pick: () => pickFile(),
    },
    persistence: {
      flush: () => persistence?.flush(),
      replaced: () => persistence?.replaced(),
    },
    offers: () => ({
      importAsNew: handle?.importAsNew,
      blobs,
      share: share?.available() ? { api: share, link: shareLinkFor } : null,
    }),
  });
  shellTools = ownTools;
  const capsVersion = createValue(0);
  const appInbox = workspaceAppInbox(handle);
  const { onError } = options;
  const views: ViewBridges = {
    app: createAppBridges(registry, store, {
      sandboxOrigin: options.sandboxOrigin,
      words: appHostWords(strings),
      inbox: options.assistant.options === false ? undefined : appInbox,
    }),
    assistant: {
      registry,
      store,
      source: options.assistant,
      scope: boot.assistantScope,
      cancelConfirm: createValue<() => void>(() => dialogs.declineConfirm("assistant")),
      apps: appInbox,
    },
    activity: activityFeed(registry, store, activeServices, strings.activityCardGone),
    ...(blobs ? { blobs } : {}),
    hold: options.holds.hold,
    mountIcon: (el, icon, px) => {
      const drawn = iconElement(icon, options.iconResolver, px);
      el.append(drawn);
      return { unmount: () => drawn.remove() };
    },
    ...(onError ? { onViewError: onError } : {}),
  };
  const reason = (tool: string, args: JsonObject) => toolReason(registry, strings, tool, args);

  const start = (mounted: HTMLElement): Stop => {
    root = mounted;
    const own =
      boot.persistence ??
      createPersistence(store, boot.storage.workspace, {
        unavailable: boot.unavailable,
        audit: { log: boot.audit, storage: boot.storage.audit },
      });
    persistence = own;
    const notFound = (text: string) => () => toasts.notify("warning", text);
    const syncHash = () =>
      createHashSync(store, {
        onNotFound: notFound(strings.notFound),
        ...(handle
          ? {
              workspaces: hashWorkspaces(handle, registry, notFound(strings.workspaceNotFound)),
            }
          : {}),
        ...(share?.available()
          ? {
              redeemLink: handle ? handle.redeem : share.redeem,
              onLinkExpired: notFound(strings.linkExpired),
            }
          : {}),
        ...(boot.storage.workspace.services
          ? {
              onSettings: () => {
                if (inbox.snapshot().api) dialogs.showSheet("notifications");
                else toasts.notify("warning", strings.notFound);
              },
            }
          : {}),
        navigate: (id, focus) =>
          stage.navigate(id, async () => {
            focus();
            await flush();
          }),
      });
    let stopHash = syncHash();
    const offersChanged = () => {
      inbox.recheck();
      capsVersion.set(capsVersion.get() + 1);
    };
    const capsChanged = () => {
      stopHash();
      stopHash = syncHash();
      offersChanged();
    };
    const stops: Stop[] = [
      () => {
        if (!boot.persistence) own.dispose();
        persistence = boot.persistence ?? null;
      },
      markSaveFailed(store),
      createThemeSync(store, document.documentElement, { quietClass: quietThemeChange }),
      () => stopHash(),
      createOutboundEvents(store, mounted, {
        registry,
        ...(handle ? { workspaces: handle.root } : {}),
      }),
      createInboundEvents(mounted, registry),
      installTooltips({ host: document.body }),
      offerAssistant(registry, options.assistant, ASSISTANT_TYPE),
      followCapabilities(activeServices, handle, capsChanged, offersChanged),
    ];
    return () => {
      for (const stop of stops.reverse()) stop();
      root = null;
    };
  };

  return {
    context,
    stage,
    panel,
    dock,
    bottomDock,
    announcer,
    toasts,
    keys,
    tileResize,
    dialogs,
    inbox,
    notifications,
    share,
    drag,
    cardMenu,
    actions: ownActions,
    switcher,
    shellTools: ownTools,
    capsVersion,
    watches,
    workspaces: handle ?? null,
    manageWorkspaces: createValue<ManageWorkspaces>(null),
    views,
    iconResolver: options.iconResolver,
    purged: boot.purged,
    holds: options.holds,
    resolveConflict: (id, keep) => persistence?.resolveConflict(id, keep),
    reason,
    openWhy: (node) => openRefusal(node, reason),
    start,
  };
}

/**
 * Follows the active workspace's backend capabilities: `onCaps` on each change of the active
 * workspace's own services (each workspace has its own client), moved to the new workspace's on a
 * switch, where `onSwitch` runs. Without a directory the boot workspace's services are the only
 * ones.
 */
function followCapabilities(
  services: () => BackendServices | undefined,
  handle: Boot["workspaces"],
  onCaps: () => void,
  onSwitch: () => void,
): Stop {
  let off = services()?.onCapabilities(onCaps);
  const offSwitch = handle?.storage.subscribe(() => {
    off?.();
    off = services()?.onCapabilities(onCaps);
    onSwitch();
  });
  return () => {
    offSwitch?.();
    off?.();
  };
}
