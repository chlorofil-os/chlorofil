import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import {
  ASSISTANT_TYPE,
  CARD_ATTR,
  type CardId,
  DEFAULT_LAYOUT_OPTIONS,
  type LayoutOptions,
  selectNode,
  type ShellLayout,
  selectTrashItems,
  type ToolCall,
  type WorkspaceState,
} from "@/core";
import { offerAssistant } from "@/shell-common/assistantOffer";
import { onNotificationOpen } from "@/core/browser/push";
import type { AssistantSource } from "@/core/assistant/provider";
import { blobAccessOf } from "@/core/browser/blobs";
import { downloadFile, pickFile, pickTextFile } from "@/core/browser/download";
import { copyText, createHashSync, deepLinkFor, shareLinkFor } from "@/core/browser/history";
import { createInboundEvents } from "@/core/browser/inbound";
import { createOutboundEvents } from "@/core/browser/outbound";
import { connectPanelViewport, isWideViewport } from "@/core/browser/panel";
import { createThemeSync } from "@/core/browser/theme";
import type { CardActions } from "@/components/cardActions";
import { createDragController } from "@/shell-common/dragController";
import { CardMenu } from "@/components/CardMenu";
import { MovePicker } from "@/components/MovePicker";
import { useLatest, useValueChange } from "@/components/hooks";
import {
  useAssistantBridge,
  useBackendCapsVersion,
  useCommandRegistry,
  useControllerSnapshot,
  useControllerStart,
  usePersistence,
  usePurgedAtBoot,
  useServices,
  useShare,
  useShellLayout,
  useToolList,
  useWorkspace,
  useWorkspaces,
  useWorkspaceStore,
} from "@/bindings/react";
import { nothingFocused } from "@/lib/dom";
import { focusStageHeading, tileSelector } from "@/shell-common/stageHeading";
import { hashWorkspaces } from "@/shell-common/workspaces";
import { EmptyTenantDialog } from "./Tenancy";
import {
  dragStyleOf,
  numberShown,
  type ShellOptions,
  setShellLocale,
  shellConfigOf,
} from "@/shell-common/strings";
import { quietThemeChange, shellRoot } from "@/shell-common/classes";
import { HistoryDialog } from "./HistoryDialog";
import { InboxDialog } from "./Inbox";
import { NotificationSettings } from "./NotificationSettings";
import { ReorderLine } from "./ReorderLine";
import { ToastStack } from "./ToastStack";
import { CardSettings } from "./CardSettings";
import { ConflictDialog } from "./ConflictDialog";
import { type ShellContext, startControllers } from "@/shell-common/controller";
import {
  type CardActionsPage,
  createCardActionsController,
} from "@/shell-common/cardActionsController";
import { createCardMenuController } from "@/shell-common/menuController";
import { createAnnounceController } from "@/shell-common/announceController";
import {
  cardActionDialogs,
  createDialogController,
  type DialogOptions,
  shellToolDialogs,
} from "@/shell-common/dialogController";
import { createInboxController } from "@/shell-common/inboxController";
import { createToastController } from "@/shell-common/toastController";
import {
  createShellToolsController,
  type ShellToolOffers,
} from "@/shell-common/shellToolsController";
import { createDockController } from "@/shell-common/dockController";
import { createPanelController } from "@/shell-common/panelController";
import { createKeysController } from "@/shell-common/keyController";
import { createStageController, type StagePage } from "@/shell-common/stageController";
import { createSwitcherController } from "@/shell-common/switcherController";
import { focusDock, focusStageTile } from "@/shell-common/dockFocus";
import { DockedCard } from "./DockedCard";
import {
  DeleteDialog,
  EmptyTrashDialog,
  ImportDialog,
  NoticeDialog,
  ShareFallbackDialog,
} from "./dialogs";
import { LayoutBody } from "./layouts";
import { QuickSwitcher } from "./QuickSwitcher";
import { ShareDialog } from "./ShareDialog";
import { ToolConfirmDialog } from "./ToolConfirmDialog";
import { WORKSPACE_MENU_BUTTON_ATTR } from "./WorkspaceMenu";
import { revealItem } from "@/shell-common/reveal";
import { installTooltips } from "@/shell-common/tooltips";

const selectTrashItemsOf = (state: WorkspaceState) => selectTrashItems(state.tree);

/** The stage card's frame (`<main>`), or null before it has rendered. */
const stageFrame = () => document.querySelector<HTMLElement>("main[data-chlorofil-card]");

/**
 * The React shell's page for the stage controller (shell-common/stageController.ts): the stage
 * body and the tiles under `<main>`; the controller's own tool call renders synchronously
 * (`flushSync`), a caller's change is given one task to render; a reveal searches the document. The
 * hash sync calls `reveal` here, not on the controller: StrictMode's second effect run stops that,
 * and a reveal it started at load with it.
 */
const STAGE_PAGE: StagePage = {
  stage: () => stageFrame()?.querySelector("[data-stage-body]") ?? stageFrame(),
  tile: (id) => stageFrame()?.querySelector(tileSelector(id, "any")),
  apply: (change, { own }) => {
    if (own) {
      flushSync(() => void change());
      return undefined;
    }
    return (async () => {
      await change();
      await new Promise((resolve) => setTimeout(resolve, 0));
    })();
  },
  reveal: (id) => revealItem(() => [document], id),
};

/**
 * The React shell's page for the card actions (shell-common/cardActionsController.ts): tiles under
 * the stage `<main>` (a sibling's icon in an icons layout after a delete), the stage heading.
 */
const CARD_ACTIONS_PAGE: CardActionsPage = {
  frame: (run) => void requestAnimationFrame(run),
  focusLost: nothingFocused,
  focusHeading: () => focusStageHeading(),
  focusNeighbour: (id) => {
    const tile =
      document.querySelector<HTMLElement>(tileSelector(id)) ??
      stageFrame()?.querySelector<HTMLElement>(`[data-layout-icons] ${tileSelector(id, "icon")}`);
    tile?.focus();
    return !!tile;
  },
  focusAdded: (id) => focusFirst(`main ${tileSelector(id)}`),
  focusAddedIcon: (id) => focusFirst(`main ${tileSelector(id, "icon")}`),
};

/** Focuses the first element matching `selector`; false when there is none. */
function focusFirst(selector: string): boolean {
  const element = document.querySelector<HTMLElement>(selector);
  element?.focus();
  return !!element;
}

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

/** The root element's classes per layout (spec 05-shell §1.2), as every shell's. */
const ROOT_CLASS: Readonly<Record<ShellLayout, string>> = shellRoot;

/**
 * Reference React shell (spec 05-shell §1.2, 09-architecture §5) in one of two layouts: `cards`
 * (the stage card fills the viewport; the navigation panel overlays it) or `classic` (top bar,
 * docked panel, stage). It starts the core controllers (theme, hash sync, key controller, outbound
 * events, panel state), registers the `ui.*` tools (the shell tools' controller,
 * shell-common/shellToolsController.ts; the body renders once they first are) and renders; the
 * behaviour is in core and the controllers. The open dialogs and the registry's confirmation are
 * the dialog queue's controller (shell-common/dialogController.ts), the toasts and the inbox theirs
 * (toastController.ts, inboxController.ts). Inbound card events (spec 09-architecture §6) are
 * handled on the same root element. The theme and hash sync run before the first paint, so a URL
 * hash wins over the stored focus (spec 05-shell §2.5). Card actions are the card actions'
 * controller (shell-common/cardActionsController.ts; `actions` is a new object whenever the `ui`
 * tools change, so the controls re-check their tools) and the card menu the menus' controller
 * (shell-common/menuController.ts); live-region announcements are the announcements' controller
 * (shell-common/announceController.ts), with sync status transitions into offline, conflict and
 * error (spec 06-persistence-sync §1.1); local edits a delete elsewhere overrode and mutations the
 * server refused are toasts, and "N conflicts" opens the conflict dialog (spec 06-persistence-sync
 * §7). Notices show in the toast stack ("Card not found", an expired link, a refused undo, Undo
 * after a trash, move or copy; spec 05-shell §5); `ui.shortcuts.open` focuses the shortcuts card
 * (decision 204) and `ui.activity.open` the activity card (decision 187; its feed is the
 * provider's, `WorkspaceInstances.activity`). With `features.notifications` the bell opens the
 * inbox (`ui.inbox.open`), server notifications also enter the toast stack, `ui.notifications.open`
 * and `#/settings/channels` open the Notifications settings (the hash from the first render, before
 * the inbox controller has started), and a notification click in the service worker focuses its
 * card. With an L4 backend the share tools are registered (`ui.share.open` opens the Share dialog)
 * and `#/s/<token>` links are redeemed (spec 06-persistence-sync §9.3). These follow the backend's
 * capabilities (`useBackendCapsVersion`): when they arrive after load (the backend was
 * unreachable), the bell and share turn on without a remount. Developer options (spec 05-shell
 * §1.2, spec 09-architecture §5) are not persisted: `layout` (default `{ default: "cards",
 * userCanChange: true }`), `chrome`, `strings` and `tiles` (shell-common/strings.ts). The card in
 * `ui.dockedCardId` shows in the dock beside the stage (spec 05-shell §1.4). `assistant` (the mount
 * option, spec 08-assistant §5): while a model provider resolves from it (or the dev stub is set)
 * and the `assistant` type is registered, the shell offers the assistant: `ui.assistant.open` is
 * registered and Plus lists the type (`offerAssistant`, plan decision 116; spec 08-assistant §1);
 * Stop in an assistant card declines the assistant's open confirmation. The page's themed tooltip
 * layer (`data-chlorofil-tip`, spec 05-shell §6.4) is installed while the shell is mounted. The
 * confirmations' answers (`answersRef`) are filled once the card actions and the shell tools exist.
 */
export function Shell({
  layout: layoutProp,
  chrome,
  strings: wording,
  tiles,
  locale,
  dock,
  assistant,
}: ShellOptions & { assistant?: AssistantSource | undefined }) {
  const store = useWorkspaceStore();
  const registry = useCommandRegistry();
  const persistence = usePersistence();
  const shareApi = useShare();
  const services = useServices();
  const capsVersion = useBackendCapsVersion();
  const purgedAtBoot = usePurgedAtBoot();
  const { workspaces } = useWorkspaces();
  const share = useMemo(
    () => (shareApi?.available() ? shareApi : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- capsVersion: capabilities changed
    [shareApi, capsVersion],
  );
  const settingsOpen = useMemo(
    () => !!services?.notifications.available(),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- capsVersion: capabilities changed
    [services, capsVersion],
  );
  const layoutDefault = layoutProp?.default ?? DEFAULT_LAYOUT_OPTIONS.default;
  const userCanChange = layoutProp?.userCanChange ?? DEFAULT_LAYOUT_OPTIONS.userCanChange;
  const layout = useMemo<LayoutOptions>(
    () => ({ default: layoutDefault, userCanChange }),
    [layoutDefault, userCanChange],
  );
  const shellLayout = useShellLayout(layout);
  const configKey = JSON.stringify([chrome, wording, tiles, locale, dock]);
  const config = useMemo(
    () => {
      const made = shellConfigOf(chrome, wording, tiles, locale, dock);
      setShellLocale(made.locale);
      return made;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by value: inline option objects
    [configKey],
  );
  const { strings } = config;
  const dragStyle = useMemo(
    () => dragStyleOf(chrome) as CSSProperties,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by value: inline option objects
    [configKey],
  );
  const rootRef = useRef<HTMLDivElement>(null);
  /**
   * Navigation panel (spec 05-shell §2.3): persisted open state in the store, the rest shell-local.
   */
  const shellContext = useMemo<ShellContext>(
    () => ({ store, registry, layout, config }),
    [store, registry, layout, config],
  );
  const answersRef = useRef<DialogOptions>({
    remove: () => undefined,
    runImport: () => undefined,
  });
  const dialogs = useMemo(
    () =>
      createDialogController(shellContext, {
        remove: (id) => answersRef.current.remove(id),
        runImport: (file, into) => answersRef.current.runImport(file, into),
      }),
    [shellContext],
  );
  const open = useControllerSnapshot(dialogs);
  const toasts = useMemo(() => createToastController(shellContext), [shellContext]);
  const inboxSource = useLatest(services);
  const inboxController = useMemo(
    () =>
      createInboxController(shellContext, {
        source: () => inboxSource.current,
        workspaceId: () => inboxSource.current?.workspaceId,
        workspaces,
        dialogs,
        clicks: onNotificationOpen,
        afterOpen: () => requestAnimationFrame(() => focusStageHeading()),
      }),
    [shellContext, inboxSource, workspaces, dialogs],
  );
  useControllerStart(inboxController, { restartOn: services });
  useEffect(() => inboxController.recheck(), [inboxController, capsVersion]);
  const { api: notifications, model: inbox } = useControllerSnapshot(inboxController);
  const panelController = useMemo(
    () =>
      createPanelController(shellContext, {
        wide: isWideViewport(),
        connectViewport: connectPanelViewport,
      }),
    [shellContext],
  );
  const panel = panelController.state;
  const dockController = useMemo(
    () =>
      createDockController(shellContext, {
        panel,
        focus: {
          intoDock: (id) => focusDock(document, id),
          toTile: (id) =>
            focusStageTile(() =>
              document.querySelector<HTMLElement>(`main article[${CARD_ATTR}="${CSS.escape(id)}"]`),
            ),
        },
      }),
    [shellContext, panel],
  );
  const hasBottomDock = config.dock.bottom;
  const bottomDockController = useMemo(
    () =>
      hasBottomDock ? createDockController(shellContext, { panel, position: "bottom" }) : null,
    [shellContext, panel, hasBottomDock],
  );
  const stageController = useMemo(
    () => createStageController(shellContext, { page: STAGE_PAGE }),
    [shellContext],
  );
  useEffect(() => installTooltips({ host: document.body }), []);
  /** The open card menu (spec 05-shell §3). */
  const cardMenu = useMemo(
    () => createCardMenuController<HTMLElement>(shellContext, { anchor: menuAnchorFor }),
    [shellContext],
  );
  const openMenu = useControllerSnapshot(cardMenu).request;
  const drag = useMemo(() => createDragController({ store, registry }), [registry, store]);

  /** The card actions' own reaction to a finished call, once they exist. */
  const toolCalledRef = useRef<(call: ToolCall) => boolean>(() => false);
  const announcer = useMemo(
    () =>
      createAnnounceController(shellContext, {
        purged: purgedAtBoot,
        toolCalled: (call) => toolCalledRef.current(call),
        workspaces,
      }),
    [shellContext, purgedAtBoot, workspaces],
  );
  const { announce } = announcer;
  const announcement = useControllerSnapshot(announcer).text;
  const notify = useCallback((text: string) => toasts.notify("warning", text), [toasts]);

  useLayoutEffect(
    () => createThemeSync(store, document.documentElement, { quietClass: quietThemeChange }),
    [store],
  );
  const navigateRef = useRef<(id: CardId, focus: () => void) => void>((_id, focus) => focus());
  useLayoutEffect(
    () =>
      createHashSync(store, {
        onNotFound: () => notify(strings.notFound),
        ...(workspaces
          ? {
              workspaces: hashWorkspaces(workspaces, registry, () =>
                notify(strings.workspaceNotFound),
              ),
            }
          : {}),
        ...(share
          ? {
              redeemLink: workspaces ? workspaces.redeem : share.redeem,
              onLinkExpired: () => notify(strings.linkExpired),
            }
          : {}),
        ...(settingsOpen ? { onSettings: () => dialogs.showSheet("notifications") } : {}),
        navigate: (id, focus) => navigateRef.current(id, focus),
        onReveal: (id) => void STAGE_PAGE.reveal?.(id),
      }),
    [store, strings, notify, share, settingsOpen, workspaces, registry, dialogs],
  );
  const uiTools = useToolList("ui");
  const cardActions = useMemo(
    () =>
      createCardActionsController<HTMLElement>(shellContext, {
        panel,
        stage: stageController,
        drag,
        cardMenu,
        announce,
        page: CARD_ACTIONS_PAGE,
        dialogs: cardActionDialogs(dialogs),
        links: { copy: copyText, deepLink: (id) => deepLinkFor(id) },
      }),
    [shellContext, panel, stageController, drag, cardMenu, announce, dialogs],
  );
  toolCalledRef.current = cardActions.toolCalled;
  const actions = useMemo<CardActions>(
    () => ({ ...cardActions }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uiTools: tools came or went
    [cardActions, uiTools],
  );
  const actionsRef = useLatest(actions);
  const watches = services?.notifications.watches;
  const workspacesRoot = workspaces?.root;
  const switcherController = useMemo(
    () =>
      createSwitcherController(shellContext, {
        page: {
          frame: (run) => requestAnimationFrame(run),
          focusStage: () => focusStageHeading(),
          focusLost: nothingFocused,
        },
        watches,
        workspaces: workspacesRoot,
        navigate: stageController.navigate,
        requestDelete: (id) => actionsRef.current.requestDelete(id),
        requestEmptyTrash: () => actionsRef.current.requestEmptyTrash(),
        beginRename: (id) => actionsRef.current.beginRename(id),
        useTemplate: (templateId, parentId) => actionsRef.current.useTemplate(templateId, parentId),
      }),
    [shellContext, watches, workspacesRoot, stageController, actionsRef],
  );
  useEffect(
    () =>
      startControllers([
        panelController,
        dockController,
        ...(bottomDockController ? [bottomDockController] : []),
        stageController,
        switcherController,
        cardMenu,
        cardActions,
        dialogs,
        toasts,
        announcer,
        drag,
      ]),
    [
      panelController,
      dockController,
      bottomDockController,
      stageController,
      switcherController,
      cardMenu,
      cardActions,
      dialogs,
      toasts,
      announcer,
      drag,
    ],
  );
  const offers = useMemo<ShellToolOffers>(
    () => ({
      importAsNew: workspaces?.importAsNew,
      rootTypes: workspaces?.rootTypes,
      blobs: services ? blobAccessOf(services.blobs) : undefined,
      share: share ? { api: share, link: shareLinkFor } : null,
    }),
    [workspaces, services, share],
  );
  const offersRef = useLatest(offers);
  const shellTools = useMemo(
    () =>
      createShellToolsController(shellContext, {
        panel,
        titles: cardActions,
        switcher: switcherController,
        cardMenu,
        dialogs: shellToolDialogs(dialogs),
        files: {
          pickImport: () => pickTextFile(".json,application/json"),
          download: downloadFile,
          pick: () => pickFile(),
        },
        persistence,
        offers: () => offersRef.current,
      }),
    [
      shellContext,
      panel,
      cardActions,
      switcherController,
      cardMenu,
      dialogs,
      persistence,
      offersRef,
    ],
  );
  answersRef.current = { remove: cardActions.remove, runImport: shellTools.runImport };
  useControllerStart(shellTools, { layout: true, restartOn: offers });
  const toolsReady = useControllerSnapshot(shellTools).ready;
  const [bodyShown, setBodyShown] = useState(false);
  if (toolsReady && !bodyShown) setBodyShown(true);
  useLayoutEffect(() => offerAssistant(registry, assistant, ASSISTANT_TYPE), [registry, assistant]);
  const assistantBridge = useAssistantBridge();
  useEffect(() => {
    assistantBridge.cancelConfirm.set(() => dialogs.declineConfirm("assistant"));
  }, [assistantBridge, dialogs]);
  const keys = useMemo(
    () => createKeysController(shellContext, { panel: panelController, stage: stageController }),
    [shellContext, panelController, stageController],
  );
  useControllerStart(keys);

  useValueChange(shellLayout, () => {
    if (!nothingFocused()) return;
    rootRef.current?.querySelector<HTMLElement>(`[${WORKSPACE_MENU_BUTTON_ATTR}]`)?.focus();
  });

  useEffect(() => {
    const root = rootRef.current;
    return root
      ? createOutboundEvents(store, root, {
          registry,
          ...(workspaces ? { workspaces: workspaces.root } : {}),
        })
      : undefined;
  }, [store, registry, workspaces]);

  useEffect(() => {
    const root = rootRef.current;
    return root ? createInboundEvents(root, registry) : undefined;
  }, [registry]);

  navigateRef.current = (id, focus) =>
    stageController.navigate(id, () => {
      flushSync(focus);
      return Promise.resolve();
    });
  const trashItems = useWorkspace(selectTrashItemsOf);

  return (
    <div
      ref={rootRef}
      data-chlorofil-workspace=""
      data-shell-layout={shellLayout}
      className={ROOT_CLASS[shellLayout]}
      style={dragStyle}
    >
      {bodyShown && (
        <LayoutBody
          shellLayout={shellLayout}
          layout={layout}
          actions={actions}
          panel={panel}
          panelController={panelController}
          stageController={stageController}
          onConflicts={dialogs.showConflicts}
          inbox={inbox}
          dock={(overlay) => (
            <DockedCard controller={dockController} actions={actions} overlay={overlay} />
          )}
          bottomDock={
            bottomDockController ? (
              <DockedCard controller={bottomDockController} actions={actions} overlay={false} />
            ) : null
          }
        />
      )}
      {openMenu ? (
        <CardMenu
          request={openMenu}
          actions={actions}
          onClose={cardMenu.close}
          fallbackFocus={focusStageHeading}
        />
      ) : null}
      {open.settings ? (
        <CardSettings
          cardId={open.settings}
          config={config}
          onClose={() => dialogs.close("settings")}
        />
      ) : null}
      {open.history ? (
        <HistoryDialog
          cardId={open.history}
          strings={strings}
          onClose={() => dialogs.close("history")}
        />
      ) : null}
      {open.picker ? (
        <MovePicker
          key={open.picker.key}
          request={open.picker}
          actions={actions}
          onClose={() => dialogs.close("picker")}
        />
      ) : null}
      <QuickSwitcher controller={switcherController} strings={strings} />

      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <ToastStack controller={toasts} strings={strings} />
      <ReorderLine drag={drag} />
      {inbox ? (
        <InboxDialog
          open={open.sheet === "inbox"}
          inbox={inbox}
          controller={inboxController}
          strings={strings}
          onClose={() => dialogs.close("sheet", "inbox")}
        />
      ) : null}
      {notifications ? (
        <NotificationSettings
          open={open.sheet === "notifications"}
          api={notifications}
          seenKinds={inbox?.get().items.map((n) => n.kind) ?? []}
          strings={strings}
          onClose={() => dialogs.close("sheet", "notifications")}
        />
      ) : null}

      <DeleteDialog
        pending={open.delete}
        strings={strings}
        onCancel={() => dialogs.close("delete")}
        onConfirm={dialogs.confirmDelete}
      />
      <EmptyTrashDialog
        open={open.emptyTrash}
        n={trashItems.length}
        links={trashItems.reduce((sum, item) => sum + item.refs, 0)}
        strings={strings}
        onCancel={() => dialogs.close("emptyTrash")}
        onConfirm={dialogs.confirmEmptyTrash}
      />
      <ImportDialog
        pending={open.import}
        strings={strings}
        hasDirectory={workspaces !== null}
        onCancel={() => dialogs.close("import")}
        onConfirm={(_file, into) => {
          if (open.import) dialogs.confirmImport(open.import, into);
        }}
      />
      <NoticeDialog
        title={strings.importFailed}
        message={open.importError}
        closeLabel={strings.close}
        onClose={() => dialogs.close("importError")}
      />
      <ShareFallbackDialog
        url={open.shareFallback}
        strings={strings}
        onClose={() => dialogs.close("shareFallback")}
      />
      <ShareDialog cardId={open.share} strings={strings} onClose={() => dialogs.close("share")} />
      <ConflictDialog
        open={open.conflicts}
        strings={strings}
        onClose={() => dialogs.close("conflicts")}
      />
      <ToolConfirmDialog
        request={open.confirm}
        strings={strings}
        showNumber={(id) => {
          const node = selectNode(store.getState().tree, id);
          return !!node && numberShown(config, node);
        }}
        onClose={dialogs.answerConfirm}
      />
      <EmptyTenantDialog strings={strings} />
    </div>
  );
}
