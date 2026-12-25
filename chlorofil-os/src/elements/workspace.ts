/**
 * `<chlorofil-workspace>` (spec 09-architecture §5): the whole shell in a shadow root, built on
 * core with vanilla DOM, in both layouts (spec 05-shell §1.2): `cards` (the stage card fills the
 * element; `[≡]`, the breadcrumb and `[⋯]` in its title bar; the navigation panel a card left of it
 * at ≥ 1024px, else an overlay) and `classic` (top bar with the toggle, the breadcrumb, Jump,
 * Theme, Export, Import, the sync status, Assistant, the bell and `[⋯]`; the panel docked at ≥
 * 1024px, the stage). The stage is a `<chlorofil-card stage>`; behaviour is core's and
 * shell-common's, shared with the React shell: the boot (shell-common/boot.ts), the persistence
 * loop, hash sync, the key controller, panel state, inbound and outbound events, and the polite
 * live region's wording (shell-common/announce.ts, spec 05-shell §6.1).
 *
 * Attributes: `storage-key` (default `chlorofil:workspace`; another key keeps its audit log under
 * `<key>:audit`), `routing` (`hash` default, or `none` when the host owns the URL: no hash sync,
 * and Back / Forward never move the host page), `layout` (`cards` default, or `classic`: the
 * developer default) and `layout-user-can-change` (`true` default, or `false`); with more than one
 * workspace (decision 108) `workspaces` (present: the local directory, or the
 * backend's with `options.backend`) and `workspace-id` (the active workspace the host sets: a
 * change opens it, with `routing="none"` the host's way to switch), and `motion-scale` (decision
 * 207: on the host as `--chlorofil-motion-scale`, over `options.motionScale`; a change applies in
 * place); `options.tiles` (decision 212) puts its geometry on the host as
 * `--chlorofil-tile-column`, `-row` and `-gap`. Properties: `registry` (card types registered while
 * connected; the host may register them itself), `storage` (a `StorageAdapter`), `directory` (a
 * `WorkspaceDirectory`: more than one workspace on it), `options` (the boot and shell options of
 * the React mount, spec 09-architecture §5; the attributes win), `iconResolver` (`(name) => string`
 * SVG markup), read-only `store` and `commands` (the command registry, spec 07-commands; undefined
 * until booted) and `ready` (decision 267: resolves once booted with persistence attached and
 * the root's role known). Methods `focusCard(id)` and `hold(reason)` (page holds, spec 05-shell
 * §1.5: the indicator under the bar and the `beforeunload` guard; card views hold through
 * `ctx.holdPage`),
 * and the page's themed tooltips (spec 05-shell §6.4). The shell has the quick switcher and palette
 * (spec 05-shell §2.7, §7), the panel's Pinned, Recent and "Jump to…" with hover peek (spec
 * 05-shell §2.3), drag and drop (spec 03-views §4), crumb menus and width folding (spec 05-shell
 * §2.2), the dock (spec 05-shell §1.4; `ui.card.dock`, `ui.card.undock`, `ui.dock.setWidth` with a
 * resize handle on its left edge and, while a model provider resolves, `ui.assistant.open`), the
 * registry's confirmation dialog (spec 07-commands §4), and gives card views `ctx.app` and
 * `ctx.assistant` (spec 02-card-types §5, 08-assistant §1) from `options.sandboxOrigin` and
 * `options.assistant` (as the React mount's, spec 09-architecture §5). Everything starts in
 * `connectedCallback` and is disposed in `disconnectedCallback`; an attribute or property change
 * restarts it (pending saves are flushed first; a `workspace-id` change only switches). Emits the
 * outbound events (spec 09-architecture §6) on itself (`chlorofil-workspace-change` on a switch),
 * and an `error` event (`detail`: the error, `phase`, `cardId`, `type`, `size`) for every view
 * failure it shows and a failed boot, after `options.onError` (spec 09-architecture §5). Notices
 * show as toasts; the workspace menu opens Templates, the activity card (decision 187) and the
 * shortcuts card (decision 204, spec 05-shell §5, §6.2). With a backend's `features.notifications`
 * the bell opens the inbox, server notifications enter the toasts, the menu opens the Notifications
 * settings (also `#/settings/channels`); with `features.activity` the activity card reads the
 * backend's feed. Capabilities that arrive after load (the backend was unreachable) turn these on
 * in place. The cards' shell actions (elements/actions.ts) give the card menu and the reveal of an
 * added card (spec 05-shell §4.2); the dialogs they and the shell tools open (delete, import,
 * Settings, picker, (at L4) Share, the sheets and the registry's confirmation) are the dialog
 * queue's controller's, drawn by elements/dialogs.ts; the toasts, the inbox and the live region are
 * their controllers' too (shell-common/toastController.ts, inboxController.ts,
 * announceController.ts); at L4 `#/s/<token>` links are redeemed (spec 06-persistence-sync §9.3).
 * In dev builds `window.__chlorofil.assistant.useStub(script)` sets the assistant's scripted
 * provider for every element on the page, as on the React mount (mount.tsx).
 */
import { assistantFiles } from "@/shell-common/assistantFiles";
import {
  ASSISTANT_TYPE,
  type CardTypeDef,
  type CommandRegistry,
  createPageHolds,
  createValue,
  type ErrorInfo,
  DEFAULT_LAYOUT_OPTIONS,
  type LayoutOptions,
  messageOf,
  type PageHold,
  registerCardType,
  selectDockSlot,
  selectShellLayout,
  type ShellLayout,
  tileConfigOf,
  watch,
  type WorkspaceDirectory,
  type WorkspaceStore,
} from "@/core";
import { createShellToolsController } from "@/shell-common/shellToolsController";
import { createHashSync, historySteps, shareLinkFor } from "@/core/browser/history";
import type { AssistantOptions, AssistantSource, ModelProvider } from "@/core/assistant/provider";
import { type AppHostOptions, createAppBridges } from "@/core/browser/appBridge";
import { blobAccessFor } from "@/core/browser/blobs";
import { createInboundEvents } from "@/core/browser/inbound";
import { createKeysController } from "@/shell-common/keyController";
import { createOutboundEvents } from "@/core/browser/outbound";
import { followSystemTheme } from "@/core/browser/theme";
import { connectPanelViewport, isWideViewport } from "@/core/browser/panel";
import {
  type AuditStorage,
  createLocalAuditStorage,
  createLocalStorageAdapter,
  localAuditStorage,
  type StorageAdapter,
} from "@/core/browser/storage";
import { createAnnounceController } from "@/shell-common/announceController";
import { assistantSourceOptions, offerAssistant } from "@/shell-common/assistantOffer";
import {
  type Boot,
  type BootOptions,
  createBoot,
  NO_HISTORY,
  whenReady,
} from "@/shell-common/boot";
import { createDragController } from "@/shell-common/dragController";
import type { ShellContext } from "@/shell-common/controller";
import { createDialogController, shellToolDialogs } from "@/shell-common/dialogController";
import { createInboxController } from "@/shell-common/inboxController";
import { createToastController } from "@/shell-common/toastController";
import { createDockController } from "@/shell-common/dockController";
import { createPanelController } from "@/shell-common/panelController";
import { focusDock, focusStageTile } from "@/shell-common/dockFocus";
import { followWatches } from "@/shell-common/watches";
import { EXIT_COPY_ATTR, joinModals } from "@/shell-common/overlays";
import { applyMotionScale } from "@/shell-common/motion";
import { applyScrollbarWidth } from "@/shell-common/scrollbar";
import { applyTileGeometry } from "@/shell-common/tiles";
import { followDebugModes } from "@/shell-common/debugOverlay";
import { guardUnload } from "@/shell-common/pageHold";
import { installTooltips } from "@/shell-common/tooltips";
import { shellRoot } from "@/shell-common/classes";
import { textButton } from "@/shell-common/dialog";
import { ElementBase } from "./elementBase";
import { popupMenuOpen } from "./menu";
import { activityFeed } from "@/shell-common/activity";
import { activeShare, hashWorkspaces, workspaceAppInbox } from "@/shell-common/workspaces";
import { onNotificationOpen } from "@/core/browser/push";
import { inboxBell } from "./notifications";
import type { InboxModel } from "@/shell-common/notifications";
import { createShellActions } from "./actions";
import { drawShellDialogs } from "./dialogs";
import {
  appHostWords,
  dragStyleOf,
  type ShellOptions,
  setShellLocale,
  shellConfigOf,
} from "@/shell-common/strings";
import { markSaveFailed } from "@/shell-common/syncStatus";
import { breadcrumb, saveBanner, topBarActions, workspaceMenu } from "./bars";
import { CARD_TAG, ChlorofilCard, VIEW_ERROR_EVENT, type ViewBridges } from "./card";
import { type DockPart, dockPart } from "./dock";
import { toastStack } from "./sheets";
import { reorderLine } from "./drag";
import { barSeparator, h, type IconResolver } from "@/shell-common/dom";
import { navPanel, type Part, panelToggle } from "./panel";
import { adoptShellStyles, shellStyled } from "./styles";
import { switcherPart } from "./switcher";
import { openManageWorkspaces } from "./workspaces";
import { revealItem } from "@/shell-common/reveal";
import { nothingFocused } from "@/lib/dom";
import { createStageController, type StageFocus } from "@/shell-common/stageController";
import { createSwitcherController } from "@/shell-common/switcherController";

export const WORKSPACE_TAG = "chlorofil-workspace";

/**
 * The element's `options`: the React mount's options (spec 09-architecture §5) without
 * `builtInTypes` (the element registers no types of its own; the host or `registry` does): the boot
 * and shell options, `sandboxOrigin` (spec 02-card-types §5.3) and `assistant` (spec 08-assistant
 * §5).
 */
export type WorkspaceOptions = Omit<BootOptions, "builtInTypes"> &
  ShellOptions &
  AppHostOptions & { readonly assistant?: AssistantOptions };

const DEFAULT_STORAGE_KEY = "chlorofil:workspace";

/**
 * Dev builds only: the console's scripted provider (core/browser/providers/stub.ts), shared by
 * every `<chlorofil-workspace>` on the page; it wins over `options.assistant` while set
 * (`AssistantSource.override`). Undefined in production builds.
 */
const devOverride = import.meta.env.DEV ? createValue<ModelProvider | null>(null) : undefined;

/**
 * Dev builds only: puts `assistant` (`useStub`, `clearStub` on `devOverride`) on
 * `window.__chlorofil`, beside what a React mount on the page put there, unless one is there.
 */
function exposeDevAssistant(): void {
  if (!devOverride || window.__chlorofil?.assistant) return;
  void import("@/core/browser/providers/stub").then(({ createStubProvider }) => {
    window.__chlorofil = {
      ...window.__chlorofil,
      assistant: {
        useStub: (script) => {
          const stub = createStubProvider(script);
          devOverride.set(stub);
          return stub;
        },
        clearStub: () => devOverride.set(null),
      },
    };
  });
}

/** A promise the element resolves itself, and whether it has. */
interface Pending {
  readonly promise: Promise<void>;
  readonly resolve: () => void;
  readonly settled: boolean;
}

/** A new unresolved `Pending`. */
function pending(): Pending {
  let settle = (): void => undefined;
  const promise = new Promise<void>((resolve) => {
    settle = resolve;
  });
  const state = {
    promise,
    settled: false,
    resolve: () => {
      state.settled = true;
      settle();
    },
  };
  return state;
}

/** The root element's classes per layout (spec 05-shell §1.2), as every shell's. */
const ROOT_CLASS: Readonly<Record<ShellLayout, string>> = shellRoot;

export class ChlorofilWorkspace extends ElementBase {
  static readonly observedAttributes = [
    "storage-key",
    "routing",
    "layout",
    "layout-user-can-change",
    "workspaces",
    "workspace-id",
    "motion-scale",
  ];

  readonly #root: ShadowRoot;
  #registry: readonly CardTypeDef[] = [];
  #storage: StorageAdapter | undefined;
  #directory: WorkspaceDirectory | undefined;
  #options: WorkspaceOptions = {};
  #iconResolver: IconResolver | undefined;
  #boot: Boot | undefined;
  #ready = pending();
  #run = 0;
  #started = false;
  #stops: (() => void)[] = [];
  #clearMotion: () => void = () => undefined;
  readonly #holds = createPageHolds();

  constructor() {
    super();
    this.#root = this.attachShadow({ mode: "open" });
    this.addEventListener(VIEW_ERROR_EVENT, (event) => {
      if (!(event instanceof CustomEvent)) return;
      const { error, ...info } = event.detail as { error: unknown } & ErrorInfo;
      this.#reportError(error, info);
    });
    for (const name of ["registry", "storage", "directory", "options", "iconResolver"]) {
      if (!Object.hasOwn(this, name)) continue;
      const value: unknown = Reflect.get(this, name);
      Reflect.deleteProperty(this, name);
      Reflect.set(this, name, value);
    }
  }

  /** Card types registered while the element is connected (spec 02-card-types §2.1). */
  get registry(): readonly CardTypeDef[] {
    return this.#registry;
  }
  set registry(types: readonly CardTypeDef[]) {
    this.#registry = types;
    this.#restart();
  }

  get storage(): StorageAdapter | undefined {
    return this.#storage;
  }
  set storage(storage: StorageAdapter | undefined) {
    this.#storage = storage;
    this.#restart();
  }

  get directory(): WorkspaceDirectory | undefined {
    return this.#directory;
  }
  set directory(directory: WorkspaceDirectory | undefined) {
    this.#directory = directory;
    this.#restart();
  }

  get options(): WorkspaceOptions {
    return this.#options;
  }
  set options(options: WorkspaceOptions) {
    this.#options = options;
    this.#restart();
  }

  get iconResolver(): IconResolver | undefined {
    return this.#iconResolver;
  }
  set iconResolver(resolver: IconResolver | undefined) {
    this.#iconResolver = resolver;
    this.#restart();
  }

  get store(): WorkspaceStore | undefined {
    return this.#boot?.store;
  }

  get commands(): CommandRegistry | undefined {
    return this.#boot?.registry;
  }

  /**
   * Resolves once the workspace has booted with its persistence attached and the caller's role on
   * the root known (decision 267, spec 09-architecture §5.2); never rejects. After it resolved, a
   * restart hands out a new one for the next boot.
   */
  get ready(): Promise<void> {
    return this.#ready.promise;
  }

  /** `workspace.nav.focus` on card `id`, caller `ui`. */
  focusCard(id: string): void {
    void this.#boot?.registry.callTool("workspace.nav.focus", { cardId: id }, "ui");
  }

  /**
   * Holds the page (spec 05-shell §1.5, decision 195): the shell shows `reason` and, while the
   * element is connected, asks the browser to confirm leaving, until the hold is released.
   */
  hold(reason: string): PageHold {
    return this.#holds.hold(reason);
  }

  connectedCallback(): void {
    this.#started = true;
    this.#start();
  }

  disconnectedCallback(): void {
    this.#started = false;
    this.#stop();
  }

  attributeChangedCallback(name: string, previous: string | null, next: string | null): void {
    if (previous === next) return;
    if (name === "motion-scale") {
      this.#applyMotion();
      return;
    }
    if (name === "workspace-id") {
      const boot = this.#boot;
      if (boot?.workspaces && next !== null) void this.#openWorkspace(boot, next);
      return;
    }
    this.#restart();
  }

  /**
   * Puts the motion scale on the host (decision 207): the `motion-scale` attribute, else
   * `options.motionScale`, as `--chlorofil-motion-scale`; neither (or not a number) sets nothing.
   */
  #applyMotion(): void {
    this.#clearMotion();
    const attr = this.getAttribute("motion-scale")?.trim();
    const scale = attr ? Number(attr) : this.#options.motionScale;
    this.#clearMotion = applyMotionScale(this, scale);
  }

  /** The host's `workspace-id`: that workspace opened, when it is another one. */
  async #openWorkspace(boot: Boot, id: string): Promise<void> {
    if (boot.workspaces?.root.getState().active === id) return;
    await boot.registry.callTool("workspace.directory.open", { workspaceId: id }, "ui");
  }

  #restart(): void {
    if (!this.#started) return;
    this.#stop();
    this.#start();
  }

  #stop(): void {
    this.#run += 1;
    if (this.#ready.settled) this.#ready = pending();
    for (const stop of this.#stops.splice(0).reverse()) stop();
    this.#boot = undefined;
    this.#root.replaceChildren();
  }

  #start(): void {
    const run = ++this.#run;
    this.#applyMotion();
    this.#stops.push(applyTileGeometry(this, tileConfigOf(this.#options.tiles)));
    this.#stops.push(applyScrollbarWidth(this));
    const offTypes = this.#registry.map((def) => registerCardType(def));
    this.#stops.push(() => {
      for (const off of offTypes) off();
    });
    const frame = h("div", { class: "h-full bg-chlorofil-desktop" });
    const themed = h("div", { class: "h-full" }, frame);
    this.#stops.push(
      adoptShellStyles(this.#root, themed, this.#options.cardStyleSheets),
      installTooltips({ host: frame, styled: shellStyled }),
      guardUnload(this.#holds),
    );
    this.#root.replaceChildren(themed);
    const routing = this.getAttribute("routing") === "none" ? "none" : "hash";
    const storage = this.#bootStorage();
    const workspaces =
      this.#directory !== undefined
        ? { directory: this.#directory }
        : this.hasAttribute("workspaces")
          ? (true as const)
          : this.#options.workspaces;
    const boot = createBoot(
      {
        ...this.#options,
        ...(workspaces ? { workspaces } : {}),
        ...(storage ? { storage } : {}),
      },
      routing === "hash" ? historySteps : NO_HISTORY,
    );
    boot().then(
      (loaded) => {
        if (run !== this.#run) {
          loaded.dispose();
          return;
        }
        this.#boot = loaded;
        this.#stops.push(() => loaded.dispose());
        this.#stops.push(followDebugModes(loaded.store, this.#root, themed));
        this.#shell(loaded, routing === "hash", frame);
        const ready = this.#ready;
        void whenReady(loaded.store).then(() => {
          if (run === this.#run) ready.resolve();
        });
        const wanted = this.getAttribute("workspace-id");
        if (wanted !== null && loaded.workspaces) void this.#openWorkspace(loaded, wanted);
      },
      (error: unknown) => {
        console.error("ChloroFilOS: the workspace could not be loaded.", error);
        if (run !== this.#run) return;
        this.#failed(frame, messageOf(error));
        this.#reportError(error, { phase: "boot" });
      },
    );
  }

  /**
   * `storage`, else a `storage-key` other than the default; undefined = `options.storage` or the
   * app's keys.
   */
  #bootStorage(): { workspace: StorageAdapter; audit: AuditStorage } | undefined {
    const key = this.getAttribute("storage-key") ?? DEFAULT_STORAGE_KEY;
    const custom = key !== DEFAULT_STORAGE_KEY;
    const audit = custom ? createLocalAuditStorage(`${key}:audit`) : localAuditStorage;
    if (this.#storage) return { workspace: this.#storage, audit };
    if (!custom || this.#options.storage) return undefined;
    return { workspace: createLocalStorageAdapter(key), audit };
  }

  /** The developer layout option (spec 05-shell §1.2): the attributes, else `options.layout`. */
  #layout(): LayoutOptions {
    const attr = this.getAttribute("layout");
    const change = this.getAttribute("layout-user-can-change");
    return {
      default:
        attr === "classic" || attr === "cards"
          ? attr
          : (this.#options.layout?.default ?? DEFAULT_LAYOUT_OPTIONS.default),
      userCanChange:
        change === "false"
          ? false
          : change === "true"
            ? true
            : (this.#options.layout?.userCanChange ?? DEFAULT_LAYOUT_OPTIONS.userCanChange),
    };
  }

  /**
   * A failure the shell shows (spec 09-architecture §5 `onError`): `options.onError`, then the
   * `error` event on the element, `detail` the error with its `ErrorInfo`. A throwing hook is
   * logged.
   */
  #reportError(error: unknown, info: ErrorInfo): void {
    try {
      this.#options.onError?.(error, info);
    } catch (hookError) {
      console.error(hookError);
    }
    this.dispatchEvent(new CustomEvent("error", { detail: { error, ...info } }));
  }

  /** The boot failed: what went wrong, and Try again (a fresh start). */
  #failed(frame: HTMLElement, message: string): void {
    const { strings } = shellConfigOf(undefined, this.#options.strings);
    const retry = textButton(strings.tryAgain, "primary");
    retry.addEventListener("click", () => this.#restart());
    frame.className = "flex h-full items-center justify-center bg-chlorofil-desktop p-4";
    frame.replaceChildren(
      h(
        "div",
        {
          role: "alert",
          class:
            "w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground shadow-sm",
        },
        h("h1", { class: "text-base font-semibold" }, strings.bootFailed),
        h("p", { class: "mt-2 break-words text-sm text-muted-foreground" }, message),
        h("div", { class: "mt-4 flex justify-end" }, retry),
      ),
    );
  }

  /**
   * The shell on a booted workspace: persistence, the `ui.*` tools, hash sync (before the first
   * render, so a URL hash wins over the stored focus, spec 05-shell §2.5), the key controller,
   * inbound and outbound events, the drag state, the confirmation dialog and the view bridges, then
   * the parts, placed per layout and moved when it changes, the dock with them. Focus after a zoom
   * (spec 05-shell §2.1, `stageFocus`): the card just left, its tile or its icon inside the tile on
   * its path (the tile when the icon never shows), once the new stage has mounted its grid;
   * anything else the stage H1.
   */
  #shell(boot: Boot, hash: boolean, frame: HTMLElement): void {
    const { store, registry } = boot;
    const stops = this.#stops;
    const { persistence } = boot;
    const layout = this.#layout();
    const config = shellConfigOf(
      this.#options.chrome,
      this.#options.strings,
      this.#options.tiles,
      this.#options.locale,
      this.#options.dock,
      this.#options.cardStyleSheets,
    );
    setShellLocale(config.locale);
    const context: ShellContext = { store, registry, layout, config };
    const panelController = createPanelController(context, {
      wide: isWideViewport(),
      connectViewport: connectPanelViewport,
    });
    const panel = panelController.state;
    stops.push(panelController.start());
    const { strings } = config;
    const drag = createDragController(context);
    const line = reorderLine(drag);
    stops.push(drag.start(), line.dispose);
    const dialogs = createDialogController(context, {
      remove: (id) => shell.controller.remove(id),
      runImport: (file, into) => shellTools.runImport(file, into),
    });
    stops.push(dialogs.start());
    const toasts = createToastController(context);
    stops.push(toasts.start());
    const handle = boot.workspaces;
    const optionsOf = assistantSourceOptions(this.#options, () => handle?.root.getState().active);
    const source: AssistantSource = {
      get options() {
        return optionsOf();
      },
      override: devOverride,
    };
    const appInbox = workspaceAppInbox(handle);
    const activeServices = () => (handle?.storage.get() ?? boot.storage).workspace.services;
    const blobs = boot.storage.workspace.services
      ? blobAccessFor(() => activeServices()?.blobs)
      : undefined;
    const bridges: ViewBridges = {
      ...(blobs ? { blobs } : {}),
      hold: this.#holds.hold,
      activity: activityFeed(registry, store, activeServices, strings.activityCardGone),
      app: createAppBridges(registry, store, {
        sandboxOrigin: this.#options.sandboxOrigin,
        words: appHostWords(strings),
        inbox: source.options === false ? undefined : appInbox,
      }),
      assistant: {
        registry,
        store,
        source,
        scope: boot.assistantScope,
        ...assistantFiles(boot, () => activeServices()?.blobs),
        cancelConfirm: createValue<() => void>(() => dialogs.declineConfirm("assistant")),
        apps: appInbox,
      },
    };
    const { services } = boot.storage.workspace;
    const watches = services
      ? followWatches(
          () => activeServices()?.notifications.watches,
          (listener) => handle?.storage.subscribe(() => listener()) ?? (() => undefined),
        )
      : undefined;
    const inboxController = createInboxController(context, {
      source: () =>
        services && activeServices()
          ? { notifications: services.notifications, workspaceId: services.workspaceId }
          : null,
      workspaceId: () => handle?.root.getState().active ?? services?.workspaceId,
      workspaces: handle ?? null,
      dialogs,
      clicks: onNotificationOpen,
    });
    if (handle) stops.push(handle.storage.subscribe(() => inboxController.recheck()));
    const stage = document.createElement(CARD_TAG);
    if (!(stage instanceof ChlorofilCard)) throw new Error(`<${CARD_TAG}> is not defined`);
    const live = h("div", { "aria-live": "polite", "data-live-region": "", class: "sr-only" });
    const announcer = createAnnounceController(context, {
      purged: boot.purged,
      toolCalled: (call) => shell.controller.toolCalled(call),
      workspaces: handle,
    });
    const { announce } = announcer;
    stops.push(
      announcer.subscribe(() => {
        live.textContent = announcer.snapshot().text;
      }),
    );
    const stageController = createStageController(context, {
      page: {
        ...stage.stagePage,
        reveal: (id) => revealItem(() => (stage.shadowRoot ? [stage.shadowRoot] : []), id),
      },
    });
    const share = handle ? activeShare(handle) : (boot.storage.workspace.share ?? null);
    const shell = createShellActions({
      context,
      iconResolver: this.#iconResolver,
      host: frame,
      panel,
      stage: {
        focusTile: (id, icon) => stage.focusTile(id, icon),
        focusHeading: () => stage.focusHeading(),
      },
      stageController,
      drag,
      announce,
      watches,
      dialogs,
    });
    const { titles } = shell;
    const switcherController = createSwitcherController(context, {
      page: {
        frame: (run) => requestAnimationFrame(run),
        focusStage: () => stage.focusHeading(),
        focusLost: nothingFocused,
      },
      watches,
      workspaces: handle?.root,
      navigate: stageController.navigate,
      requestDelete: shell.controller.requestDelete,
      requestEmptyTrash: shell.controller.requestEmptyTrash,
    });
    stops.push(
      switcherPart(frame, switcherController, {
        store,
        strings,
        iconResolver: this.#iconResolver,
        focusStage: () => stage.focusHeading(),
      }),
      switcherController.start(),
    );
    const shellTools = createShellToolsController(context, {
      panel,
      titles: shell.controller,
      switcher: switcherController,
      cardMenu: shell.cardMenu,
      dialogs: shellToolDialogs(dialogs),
      files: shell.toolFiles,
      persistence,
      offers: () => ({
        importAsNew: handle?.importAsNew,
        blobs,
        share: share ? { api: share, link: shareLinkFor } : null,
      }),
    });
    stops.push(shell.start(), shellTools.start(), offerAssistant(registry, source, ASSISTANT_TYPE));
    stops.push(announcer.start(), markSaveFailed(store));
    stops.push(
      drawShellDialogs({
        context,
        iconResolver: this.#iconResolver,
        host: frame,
        dialogs,
        importAsNew: !!handle?.importAsNew,
        blobs,
        share,
        inbox: inboxController,
        notifications: () => {
          const { api } = inboxController.snapshot();
          return api ? (activeServices()?.notifications ?? api) : null;
        },
      }),
    );
    if (hash) {
      stops.push(
        createHashSync(store, {
          onNotFound: () => toasts.notify("warning", strings.notFound),
          ...(handle
            ? {
                workspaces: hashWorkspaces(handle, registry, () =>
                  toasts.notify("warning", strings.workspaceNotFound),
                ),
              }
            : {}),
          ...(share?.available()
            ? {
                redeemLink: share.redeem,
                onLinkExpired: () => toasts.notify("warning", strings.linkExpired),
              }
            : {}),
          ...(services
            ? {
                onSettings: () => {
                  if (inboxController.snapshot().api) dialogs.showSheet("notifications");
                  else toasts.notify("warning", strings.notFound);
                },
              }
            : {}),
          navigate: (id, focus) =>
            stageController.navigate(id, () => {
              focus();
              return Promise.resolve();
            }),
        }),
      );
    }
    stops.push(
      createKeysController(context, { panel: panelController, stage: stageController }).start(),
    );
    stops.push(
      createOutboundEvents(store, this, {
        registry,
        ...(handle ? { workspaces: handle.root } : {}),
      }),
    );
    stops.push(followSystemTheme(store));

    stage.store = store;
    stage.commands = registry;
    stage.iconResolver = this.#iconResolver;
    stage.config = config;
    stage.titles = titles;
    stage.actions = shell.actions;
    stage.stageController = stageController;
    stage.inbound = false;
    stage.drag = drag;
    stage.bridges = bridges;
    stage.setAttribute("stage", "");
    stage.setAttribute("card-id", store.getState().ui.focusId);
    stage.className = "flex min-h-0 min-w-0 flex-1 flex-col";
    const focusStage = () => stage.focusHeading();
    const stageFocus: StageFocus = {
      toHeading: () => requestAnimationFrame(() => stage.focusHeading()),
      toTile: (target, current) => {
        const attempt = (tries: number) => {
          if (!current()) return;
          if (stage.focusTile(target.thumbnail, target.left)) return;
          if (tries > 0) requestAnimationFrame(() => attempt(tries - 1));
          else if (!stage.focusTile(target.thumbnail)) stage.focusHeading();
        };
        requestAnimationFrame(() => attempt(2));
      },
    };

    const sources = {
      store,
      registry,
      panel,
      panelController,
      layout,
      config,
      iconResolver: this.#iconResolver,
      focusStage,
      navigate: stageController.navigate,
      actions: shell.actions,
      watches,
      drag,
      ...(handle
        ? {
            workspaces: {
              root: handle.root,
              manage: (create: boolean) =>
                openManageWorkspaces(frame, handle, registry, strings, create, this.#iconResolver),
            },
          }
        : {}),
      peekBlocked: () =>
        drag.snapshot().source !== null ||
        popupMenuOpen() ||
        !!frame.querySelector(
          `dialog[open], [role="menu"]:not([hidden]), :popover-open:not([${EXIT_COPY_ATTR}], [role="tooltip"], [data-toast-stack])`,
        ),
    };
    let bottomDock: DockPart | null = null;
    const dockController = createDockController(context, {
      panel,
      focus: {
        intoDock: (id) => {
          const card =
            id !== undefined && bottomDock && selectDockSlot(store.getState(), id) === "bottom"
              ? bottomDock.element
              : dock.element;
          focusDock(card.shadowRoot ?? document, id);
        },
        toTile: (id) => focusStageTile(() => stage.tileElement(id)),
      },
    });
    const setUpDockCard = (card: ChlorofilCard) => {
      card.store = store;
      card.commands = registry;
      card.iconResolver = this.#iconResolver;
      card.config = config;
      card.titles = titles;
      card.actions = shell.actions;
      card.inbound = false;
      card.drag = drag;
      card.bridges = bridges;
    };
    const dock = dockPart(dockController, config, setUpDockCard);
    const bottomDockController = config.dock.bottom
      ? createDockController(context, { panel, position: "bottom" })
      : null;
    bottomDock = bottomDockController
      ? dockPart(bottomDockController, config, setUpDockCard)
      : null;
    stops.push(dock.dispose, dockController.start());
    if (bottomDock && bottomDockController) {
      stops.push(bottomDock.dispose, bottomDockController.start());
    }
    const header = workspaceMenu(sources, { header: true });
    const parts: Record<
      "toggle" | "path" | "actions" | "menu" | "header" | "nav" | "banner" | "toasts",
      Part
    > = {
      toggle: panelToggle(sources),
      path: breadcrumb(sources),
      actions: topBarActions(sources),
      menu: workspaceMenu(sources),
      header,
      nav: navPanel({ ...sources, header: header.element }),
      banner: saveBanner(sources, this.#holds),
      toasts: toastStack(toasts, strings, this.#iconResolver),
    };
    stops.push(() => {
      for (const part of Object.values(parts)) part.dispose();
    });
    const toggle = parts.toggle.element;
    const path = parts.path.element;
    const menu = parts.menu.element;
    const nav = parts.nav.element;
    const banner = parts.banner.element;
    const toastsElement = parts.toasts.element;
    stops.push(joinModals(toastsElement, this.#root));
    banner.slot = "banner";

    frame.setAttribute("data-chlorofil-workspace", "");
    for (const [name, value] of Object.entries(dragStyleOf(this.#options.chrome))) {
      frame.style.setProperty(name, value);
    }
    stops.push(createInboundEvents(frame, registry));

    let bell: { readonly model: InboxModel; readonly part: Part } | null = null;
    const leading = h("div", {
      slot: "leading",
      class: "flex min-w-0 max-w-max flex-[1_1_24rem] items-center gap-3",
    });
    const trailing = h("div", { slot: "trailing", class: "flex shrink-0 items-center gap-3" });
    const arrange = (shellLayout: ShellLayout) => {
      frame.className = ROOT_CLASS[shellLayout];
      frame.setAttribute("data-shell-layout", shellLayout);
      if (shellLayout === "cards") {
        path.className = "min-w-0 overflow-hidden";
        leading.replaceChildren(toggle, barSeparator(), path, barSeparator());
        trailing.replaceChildren(barSeparator(), ...(bell ? [bell.part.element] : []), menu);
        stage.replaceChildren(leading, trailing, banner);
        const row = h("div", { class: "flex min-h-0 flex-1 gap-2" }, nav, stage);
        if (bottomDock) {
          const column = h("div", { class: "flex min-h-0 flex-1 flex-col gap-2" }, row);
          frame.replaceChildren(column, live, toastsElement, line.element);
          dock.place(row, stage);
          bottomDock.place(column, stage);
        } else {
          frame.replaceChildren(row, live, toastsElement, line.element);
          dock.place(row, stage);
        }
        return;
      }
      path.className = "min-w-0 flex-1 overflow-hidden";
      stage.replaceChildren();
      const row = h(
        "div",
        {
          class: bottomDock
            ? "flex min-h-0 flex-1 gap-2"
            : "flex min-w-0 flex-1 gap-2 bg-chlorofil-desktop p-2",
        },
        stage,
      );
      const area = bottomDock
        ? h(
            "div",
            { class: "flex min-h-0 min-w-0 flex-1 flex-col gap-2 bg-chlorofil-desktop p-2" },
            row,
          )
        : row;
      frame.replaceChildren(
        h(
          "header",
          { class: "shrink-0 border-b border-border bg-card" },
          h(
            "div",
            { class: "flex h-12 items-center gap-2 px-3" },
            toggle,
            barSeparator(),
            path,
            parts.actions.element,
            ...(bell ? [bell.part.element] : []),
            menu,
          ),
          banner,
        ),
        h("div", { class: "flex min-h-0 flex-1" }, nav, area),
        live,
        toastsElement,
        line.element,
      );
      dock.place(row, stage);
      bottomDock?.place(area, stage);
    };
    arrange(selectShellLayout(store.getState(), layout));
    /** The bell follows the inbox: drawn while it is on, the bar arranged again on each change. */
    const drawBell = () => {
      const { model } = inboxController.snapshot();
      if (bell?.model === model) return;
      bell?.part.dispose();
      bell = model
        ? { model, part: inboxBell(model, registry, strings, this.#iconResolver) }
        : null;
      arrange(selectShellLayout(store.getState(), layout));
    };
    stops.push(inboxController.subscribe(drawBell), inboxController.start(), () =>
      bell?.part.dispose(),
    );
    if (services) stops.push(services.onCapabilities(() => inboxController.recheck()));
    stops.push(
      watch(store, (state) => selectShellLayout(state, layout), arrange),
      stageController.start(),
      stageController.subscribe(() => {
        const { focusId } = stageController.snapshot();
        stage.setAttribute("card-id", focusId);
        stageController.settle(stageFocus);
      }),
    );
    stageController.settle();
  }
}

/**
 * Defines `<chlorofil-card>` and `<chlorofil-workspace>` once per page; in dev builds also the
 * console's `window.__chlorofil.assistant`.
 */
export function defineChlorofilElements(): void {
  exposeDevAssistant();
  if (!customElements.get(CARD_TAG)) customElements.define(CARD_TAG, ChlorofilCard);
  if (!customElements.get(WORKSPACE_TAG)) customElements.define(WORKSPACE_TAG, ChlorofilWorkspace);
}

declare global {
  interface HTMLElementTagNameMap {
    "chlorofil-workspace": ChlorofilWorkspace;
    "chlorofil-card": ChlorofilCard;
  }
}
