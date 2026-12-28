/**
 * The model of a shell (decisions 222, 240): what every shell renders from, built once per boot. The
 * framework's part is the page (`ShellPage`); there are no shell rules here, those are the
 * controllers' and core's.
 */
import { assistantFiles } from "./assistantFiles";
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
  type WorkspaceStore,
} from "@/core";
import type { AssistantBridge, AssistantSource } from "@/core/assistant/provider";
import { type AppHostOptions, createAppBridges } from "@/core/browser/appBridge";
import { blobAccessFor } from "@/core/browser/blobs";
import { onNotificationOpen } from "@/core/browser/push";
import type { NotificationsApi } from "@/core/browser/services";
import type { ShareApi } from "@/core/browser/shareClient";
import { downloadFile, pickFile, pickTextFile } from "@/core/browser/download";
import { copyText, createHashSync, deepLinkFor, shareLinkFor } from "@/core/browser/history";
import { connectPanelViewport, isWideViewport } from "@/core/browser/panel";
import { createInboundEvents } from "@/core/browser/inbound";
import { createOutboundEvents } from "@/core/browser/outbound";
import { activityFeed } from "./activity";
import { type AnnounceController, createAnnounceController } from "./announceController";
import { offerAssistant } from "./assistantOffer";
import type { Boot } from "./boot";
import {
  type CardActionsController,
  type CardActionsPage,
  createCardActionsController,
} from "./cardActionsController";
import type { ShellContext, Stop } from "./controller";
import { openRefusal, toolReason } from "./controls";
import { createDialogController, type DialogController } from "./dialogController";
import { createDockController, type DockController, type DockFocus } from "./dockController";
import { iconElement, type IconResolver } from "./dom";
import { createDragController, type DragController } from "./dragController";
import { createInboxController, type InboxController } from "./inboxController";
import { createKeysController, type KeyController } from "./keyController";
import {
  type CardMenuController,
  type CardMenuRequest,
  createCardMenuController,
} from "./menuController";
import { createPanelController, type PanelController } from "./panelController";
import { createShellToolsController, type ShellToolsController } from "./shellToolsController";
import { createStageController, type StageController, type StagePage } from "./stageController";
import { appHostWords, type ShellOptions, setShellLocale, shellConfigOf } from "./strings";
import { createSwitcherController, type SwitcherController } from "./switcherController";
import { markSaveFailed } from "./syncStatus";
import { createTileResizeController, type TileResizeController } from "./tileResizeController";
import { createToastController, type ToastController } from "./toastController";
import { followWatches } from "./watches";
import { activeShare, followCapabilities, hashWorkspaces, workspaceAppInbox } from "./workspaces";
import type { WatchesApi } from "@/core/browser/services";

/** The shell options a shell renders with, besides the boot's. */
export interface ShellModelOptions extends ShellOptions, AppHostOptions {
  /** Where assistant cards get their model provider (spec 08-assistant §5). */
  readonly assistant: AssistantSource;
  /** The mount's page holds (spec 05-shell §1.5). */
  readonly holds: PageHolds;
  /**
   * SVG markup for an icon name (spec 09-architecture §5), in a shell that bundles no icon library;
   * a name it does not resolve shows a glyph.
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

/** A mounted shell's model. */
export interface ShellModel {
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
  /** The active workspace's share API (spec 06-persistence-sync §9.3), not available below L4. */
  readonly share: ShareApi;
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
  /** The active workspace's card watches (the card menu's Watch items); empty without a backend. */
  readonly watches: WatchesApi;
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
  /**
   * Attaches the shell to its mounted workspace root, where inbound events are handled; returns the
   * stop. Late capabilities (decision 129) start the hash sync again, so share links are redeemed
   * once sharing is on.
   */
  readonly start: (root: HTMLElement, options?: ShellStartOptions) => Stop;
}

/** How `start` attaches a shell that is an element of its own. */
interface ShellStartOptions {
  /** Where the outbound events are dispatched; default the root. */
  readonly events?: HTMLElement;
  /** False: the URL is not this shell's; default true. */
  readonly hash?: boolean;
}

/** The shell's page: where its parts are, how a change gets rendered, where focus goes. */
export interface ShellPage {
  readonly stage: StagePage;
  readonly actions: CardActionsPage;
  /** What can anchor the card menu of `id` when no entry point asked for it. */
  readonly menuAnchor: (
    id: CardId,
  ) => Pick<CardMenuRequest<HTMLElement>, "opener" | "trigger"> | undefined;
  readonly dock: DockFocus;
  /** Runs `focus`, a hash change's focus change in a zoom; resolves once it is rendered. */
  readonly show: (focus: () => void) => Promise<void>;
  /** What the hash sync reveals a leaf with; default the stage controller's `reveal`. */
  readonly reveal?: (id: CardId) => void;
  /** Moves keyboard focus after a notification from the inbox opened its card. */
  readonly inboxOpened?: () => void;
  /** Starts what the page itself needs while the shell is attached; returns the stop. */
  readonly attach?: (root: HTMLElement, store: WorkspaceStore) => Stop;
}

/** The developer layout option with its defaults (spec 05-shell §1.2). */
function layoutOf(layout: Partial<LayoutOptions> | undefined): LayoutOptions {
  return {
    default: layout?.default ?? DEFAULT_LAYOUT_OPTIONS.default,
    userCanChange: layout?.userCanChange ?? DEFAULT_LAYOUT_OPTIONS.userCanChange,
  };
}

/** The shell model of a booted workspace. Nothing runs until its controllers and `start` do. */
export function createShellModel(
  boot: Boot,
  options: ShellModelOptions,
  page: ShellPage,
): ShellModel {
  const { store, registry } = boot;
  const config = shellConfigOf(options);
  setShellLocale(config.locale);
  const { strings } = config;
  const context: ShellContext = { store, registry, layout: layoutOf(options.layout), config };
  const stage = createStageController(context, { page: page.stage });
  const panel = createPanelController(context, {
    wide: isWideViewport(),
    connectViewport: connectPanelViewport,
  });
  const dock = createDockController(context, {
    panel: panel.state,
    focus: page.dock,
  });
  const bottomDock = config.dock.bottom
    ? createDockController(context, { panel: panel.state, position: "bottom" })
    : null;
  let actions: CardActionsController<HTMLElement> | null = null;
  const announcer = createAnnounceController(context, {
    purged: boot.purged,
    toolCalled: (call) => actions?.toolCalled(call) ?? false,
    workspaces: boot.workspaces,
  });
  const toasts = createToastController(context);
  const keys = createKeysController(context, { panel, stage });
  const tileResize = createTileResizeController(context);
  const handle = boot.workspaces;
  const activeServices = () => handle.storage.get().workspace.services;
  const blobs = blobAccessFor(() => activeServices()?.blobs);
  const { persistence } = boot;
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
    workspaceId: () => handle.root.getState().active,
    workspaces: handle,
    dialogs,
    clicks: onNotificationOpen,
    afterOpen: page.inboxOpened,
  });
  const notifications = () => {
    const { api } = inbox.snapshot();
    return api ? (activeServices()?.notifications ?? api) : null;
  };
  const drag = createDragController(context);
  const cardMenu = createCardMenuController<HTMLElement>(context, {
    anchor: page.menuAnchor,
  });
  const ownActions = createCardActionsController<HTMLElement>(context, {
    panel: panel.state,
    stage,
    drag,
    cardMenu,
    announce: announcer.announce,
    page: page.actions,
    dialogs,
    links: { copy: copyText, deepLink: (id) => deepLinkFor(id) },
  });
  actions = ownActions;
  const watches = followWatches(
    () => activeServices()?.notifications.watches,
    (listener) => handle.storage.subscribe(() => listener()),
  );
  const switcher = createSwitcherController(context, {
    page: {
      frame: page.actions.frame,
      focusStage: page.actions.focusHeading,
      focusLost: page.actions.focusLost,
    },
    watches,
    workspaces: handle.root,
    navigate: stage.navigate,
    requestDelete: ownActions.requestDelete,
    requestEmptyTrash: ownActions.requestEmptyTrash,
    beginRename: ownActions.beginRename,
    useTemplate: ownActions.useTemplate,
  });
  const share = activeShare(handle);
  const ownTools = createShellToolsController(context, {
    panel: panel.state,
    titles: ownActions,
    switcher,
    cardMenu,
    dialogs,
    files: {
      pickImport: () => pickTextFile(".json,application/json"),
      download: downloadFile,
      pick: () => pickFile(),
    },
    persistence: {
      flush: () => persistence.flush(),
      replaced: () => persistence.replaced(),
    },
    offers: () => ({
      importAsNew: handle.importAsNew,
      rootTypes: handle.rootTypes,
      blobs: activeServices() ? blobs : undefined,
      share: share.available() ? { api: share, link: shareLinkFor } : null,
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
      ...assistantFiles(boot, () => activeServices()?.blobs),
      cancelConfirm: createValue<() => void>(() => dialogs.declineConfirm("assistant")),
      apps: appInbox,
    },
    activity: activityFeed(registry, store, activeServices, strings.activityCardGone),
    ...(boot.storage.workspace.services ? { blobs } : {}),
    hold: options.holds.hold,
    mountIcon: (el, icon, px) => {
      const drawn = iconElement(icon, options.iconResolver, px);
      el.append(drawn);
      return { unmount: () => drawn.remove() };
    },
    ...(onError ? { onViewError: onError } : {}),
  };
  const reason = (tool: string, args: JsonObject) => toolReason(registry, strings, tool, args);

  const start = (
    root: HTMLElement,
    { events = root, hash = true }: ShellStartOptions = {},
  ): Stop => {
    const notFound = (text: string) => () => toasts.notify("warning", text);
    const settingsOffered = () => activeServices()?.notifications.available() ?? false;
    let handles = { links: false, settings: false };
    const syncHash = () => {
      handles = { links: share.available(), settings: settingsOffered() };
      return createHashSync(store, {
        onNotFound: notFound(strings.notFound),
        workspaces: hashWorkspaces(handle, registry, notFound(strings.workspaceNotFound)),
        ...(handles.links
          ? {
              redeemLink: handle.redeem,
              onLinkExpired: notFound(strings.linkExpired),
            }
          : {}),
        ...(handles.settings ? { onSettings: () => dialogs.showSheet("notifications") } : {}),
        navigate: (id, focus) => stage.navigate(id, () => page.show(focus)),
        onReveal: page.reveal ?? stage.reveal,
      });
    };
    let stopHash = hash ? syncHash() : null;
    /**
     * The hash sync starts again only for URLs it does not handle yet: started again while a share
     * link opens its workspace, it would drop the link.
     */
    const offersChanged = () => {
      const gained =
        (share.available() && !handles.links) || (settingsOffered() && !handles.settings);
      if (stopHash && gained) {
        stopHash();
        stopHash = syncHash();
      }
      inbox.recheck();
      capsVersion.set(capsVersion.get() + 1);
    };
    const stops: Stop[] = [
      markSaveFailed(store),
      page.attach?.(root, store) ?? (() => undefined),
      () => stopHash?.(),
      createOutboundEvents(store, events, {
        registry,
        workspaces: handle.root,
      }),
      createInboundEvents(root, registry),
      offerAssistant(registry, options.assistant, ASSISTANT_TYPE),
      followCapabilities(handle, offersChanged),
    ];
    return () => {
      for (const stop of stops.reverse()) stop();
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
    workspaces: handle,
    manageWorkspaces: createValue<ManageWorkspaces>(null),
    views,
    iconResolver: options.iconResolver,
    purged: boot.purged,
    holds: options.holds,
    resolveConflict: (id, keep) => persistence.resolveConflict(id, keep),
    reason,
    openWhy: (node) => openRefusal(node, reason),
    start,
  };
}
