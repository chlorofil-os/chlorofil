/**
 * `<chlorofil-workspace>`: the whole shell in a shadow root. Attributes, properties and events: spec
 * 09-architecture §5.2. `#shell` wires the controllers, `arrange` places the parts per layout.
 */
import {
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
import { historySteps } from "@/core/browser/history";
import type { AssistantOptions, ModelProvider } from "@/core/assistant/provider";
import type { AppHostOptions } from "@/core/browser/appBridge";
import { followSystemTheme } from "@/core/browser/theme";
import { createLocalWorkspaceDirectory } from "@/core/browser/workspaces";
import { assistantSourceOptions } from "@/shell-common/assistantOffer";
import {
  type Boot,
  type BootOptions,
  createBoot,
  NO_HISTORY,
  whenReady,
} from "@/shell-common/boot";
import type { Stop } from "@/shell-common/controller";
import { createShellModel, type ManageWorkspaces } from "@/shell-common/shellModel";
import { EXIT_COPY_ATTR, joinModals } from "@/shell-common/overlays";
import { applyMotionScale } from "@/shell-common/motion";
import { applyScrollbarWidth } from "@/shell-common/scrollbar";
import { applyTileGeometry } from "@/shell-common/tiles";
import { followDebugModes } from "@/shell-common/debugOverlay";
import { guardUnload } from "@/shell-common/pageHold";
import { installTooltips } from "@/shell-common/tooltips";
import { bootFailureFrame, bootFailurePanel, shellRoot } from "@/shell-common/classes";
import { textButton } from "@/shell-common/dialog";
import { ElementBase } from "./elementBase";
import { popupMenuOpen } from "./menu";
import { inboxBell } from "./notifications";
import type { InboxModel } from "@/shell-common/notifications";
import { type CardActions, cardMenuButtons, drawCardMenu } from "./actions";
import { drawShellDialogs } from "./dialogs";
import { dragStyleOf, type ShellOptions, shellConfigOf } from "@/shell-common/strings";
import { breadcrumb, saveBanner, topBarActions, workspaceMenu } from "./bars";
import { CARD_TAG, ChlorofilCard, VIEW_ERROR_EVENT } from "./card";
import { dockPart } from "./dock";
import { toastStack } from "./sheets";
import { reorderLine } from "./drag";
import { barSeparator, h, type IconResolver, setStyle } from "@/shell-common/dom";
import { navPanel, type Part, panelToggle } from "./panel";
import { adoptShellStyles, shellStyled } from "./styles";
import { shellPage } from "./shellPage";
import { switcherPart } from "./switcher";
import { openManageWorkspaces } from "./workspaces";
import { followEmptyTenant } from "./tenancy";
import type { StageFocus } from "@/shell-common/stageController";
import { nothingFocused } from "@/lib/dom";
import { WORKSPACE_MENU_BUTTON_ATTR } from "@/shell-common/workspaceMenuEntries";

export const WORKSPACE_TAG = "chlorofil-workspace";

/**
 * The element's `options`: the React mount's options (spec 09-architecture §5) without
 * `builtInTypes` (the element registers no types of its own; the host or `registry` does): the boot
 * and shell options, `sandboxOrigin` (spec 02-card-types §5.3) and `assistant` (spec 08-assistant
 * §5).
 */
type WorkspaceOptions = Omit<BootOptions, "builtInTypes"> &
  ShellOptions &
  AppHostOptions & { readonly assistant?: AssistantOptions };

const DEFAULT_STORAGE_PREFIX = "chlorofil";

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

export class ChlorofilWorkspace extends ElementBase {
  static readonly observedAttributes = [
    "storage-prefix",
    "routing",
    "layout",
    "layout-user-can-change",
    "workspace-id",
    "motion-scale",
  ];

  readonly #root: ShadowRoot;
  #registry: readonly CardTypeDef[] = [];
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
    for (const name of ["registry", "directory", "options", "iconResolver"]) {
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
      if (boot && next !== null) void this.#openWorkspace(boot, next);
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
    if (boot.workspaces.root.getState().active === id) return;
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
    const directory = this.#bootDirectory();
    const boot = createBoot(
      { ...this.#options, ...(directory ? { directory } : {}) },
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
        if (wanted !== null) void this.#openWorkspace(loaded, wanted);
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
   * `directory`, else the local directory under a `storage-prefix` other than the default (unless
   * `options` name a directory or a backend); undefined = `options.directory`, the backend's or
   * the app's keys.
   */
  #bootDirectory(): WorkspaceDirectory | undefined {
    if (this.#directory) return this.#directory;
    const prefix = this.getAttribute("storage-prefix") ?? DEFAULT_STORAGE_PREFIX;
    if (prefix === DEFAULT_STORAGE_PREFIX || this.#options.directory || this.#options.backend) {
      return undefined;
    }
    return createLocalWorkspaceDirectory(prefix);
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
    const { strings } = shellConfigOf({ strings: this.#options.strings });
    const retry = textButton(strings.tryAgain, "primary");
    retry.addEventListener("click", () => this.#restart());
    frame.className = bootFailureFrame;
    frame.replaceChildren(
      h(
        "div",
        {
          role: "alert",
          class: bootFailurePanel,
        },
        h("h1", { class: "text-base font-semibold" }, strings.bootFailed),
        h("p", { class: "mt-2 break-words text-sm text-muted-foreground" }, message),
        h("div", { class: "mt-4 flex justify-end" }, retry),
      ),
    );
  }

  /**
   * The shell on a booted workspace. The hash sync starts before the first render, so a URL hash wins
   * over the stored focus (spec 05-shell §2.5), and the inbox, the dialogs and the stage once
   * the parts are in place. Focus after a zoom (spec 05-shell §2.1, `stageFocus`): the card just left, its tile or
   * its icon inside the tile on its path (the tile when the icon never shows), once the new stage
   * has mounted its grid; anything else the stage H1, unless the new view took focus itself (the
   * trash's highlighted row).
   */
  #shell(boot: Boot, hash: boolean, frame: HTMLElement): void {
    const { store, registry, workspaces } = boot;
    const stops = this.#stops;
    const iconResolver = this.#iconResolver;
    const stage = document.createElement(CARD_TAG);
    if (!(stage instanceof ChlorofilCard)) throw new Error(`<${CARD_TAG}> is not defined`);
    const optionsOf = assistantSourceOptions(
      this.#options,
      () => workspaces.root.getState().active,
    );
    const menuButtons = cardMenuButtons();
    const shell = createShellModel(
      boot,
      {
        ...this.#options,
        layout: this.#layout(),
        assistant: {
          get options() {
            return optionsOf();
          },
          override: devOverride,
        },
        holds: this.#holds,
        iconResolver,
      },
      shellPage({
        store,
        stage,
        menuButton: menuButtons.get,
        dockCard: (id) =>
          id !== undefined && bottomDock && selectDockSlot(store.getState(), id) === "bottom"
            ? bottomDock.element
            : dock.element,
      }),
    );
    const {
      context,
      actions,
      announcer,
      dialogs,
      drag,
      inbox,
      shellTools,
      stage: stageController,
    } = shell;
    const { layout, config } = context;
    const { strings } = config;
    const focusStage = () => stage.focusHeading();
    const line = reorderLine(drag);
    const live = h("div", { "aria-live": "polite", "data-live-region": "", class: "sr-only" });
    let stopTools: Stop = () => undefined;
    const startTools = () => {
      stopTools();
      stopTools = shellTools.start();
    };
    stops.push(
      shell.panel.start(),
      drag.start(),
      line.dispose,
      dialogs.start(),
      shell.toasts.start(),
      announcer.subscribe(() => {
        live.textContent = announcer.snapshot().text;
      }),
      switcherPart(frame, shell.switcher, { store, strings, iconResolver, focusStage }),
      shell.switcher.start(),
      shell.cardMenu.start(),
      actions.start(),
      drawCardMenu(shell, frame, focusStage),
    );
    startTools();
    stops.push(
      () => stopTools(),
      shell.capsVersion.subscribe(startTools),
      announcer.start(),
      shell.start(frame, { events: this, hash }),
      shell.keys.start(),
      followSystemTheme(store),
    );

    const cardActions: CardActions = {
      openMenu: actions.openMenu,
      bindMenuButton: menuButtons.bind,
      add: actions.add,
      requestDelete: actions.requestDelete,
      share: actions.shareButton,
      shareTool: actions.shareTool,
    };
    const setUpCard = (card: ChlorofilCard) => {
      card.store = store;
      card.commands = registry;
      card.iconResolver = iconResolver;
      card.config = config;
      card.titles = { bind: (id, title) => actions.bindTitle(id, () => title) };
      card.actions = cardActions;
      card.inbound = false;
      card.drag = drag;
      card.bridges = shell.views;
    };
    setUpCard(stage);
    stage.stageController = stageController;
    stage.setAttribute("stage", "");
    stage.setAttribute("card-id", store.getState().ui.focusId);
    stage.className = "flex min-h-0 min-w-0 flex-1 flex-col";
    const stageFocus: StageFocus = {
      toHeading: () =>
        requestAnimationFrame(() => {
          if (!stage.shadowRoot?.activeElement) stage.focusHeading();
        }),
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
      panel: shell.panel.state,
      panelController: shell.panel,
      layout,
      config,
      iconResolver,
      focusStage,
      navigate: stageController.navigate,
      actions: cardActions,
      watches: shell.watches,
      drag,
      shell: {
        context,
        panel: shell.panel,
        dialogs,
        workspaces,
        manageWorkspaces: {
          set: (shown: ManageWorkspaces) =>
            openManageWorkspaces(frame, workspaces, context, shown === "create", iconResolver),
        },
      },
      peekBlocked: () =>
        drag.snapshot().source !== null ||
        popupMenuOpen() ||
        !!frame.querySelector(
          `dialog[open], [role="menu"]:not([hidden]), :popover-open:not([${EXIT_COPY_ATTR}], [role="tooltip"], [data-toast-stack])`,
        ),
    };
    const dock = dockPart(shell.dock, config, setUpCard);
    const bottomDock = shell.bottomDock ? dockPart(shell.bottomDock, config, setUpCard) : null;
    stops.push(dock.dispose, shell.dock.start());
    if (bottomDock && shell.bottomDock) stops.push(bottomDock.dispose, shell.bottomDock.start());
    const header = workspaceMenu(sources, { header: true });
    const parts: Record<
      "toggle" | "path" | "actions" | "menu" | "header" | "nav" | "toasts",
      Part
    > = {
      toggle: panelToggle(sources),
      path: breadcrumb(sources),
      actions: topBarActions(sources),
      menu: workspaceMenu(sources),
      header,
      nav: navPanel({ ...sources, header, cardMenu: shell.cardMenu }),
      toasts: toastStack(shell.toasts, strings, iconResolver),
    };
    const banner = saveBanner(sources, this.#holds);
    stops.push(banner.dispose, () => {
      for (const part of Object.values(parts)) part.dispose();
    });
    const toggle = parts.toggle.element;
    const path = parts.path.element;
    const menu = parts.menu.element;
    const nav = parts.nav.element;
    const toastsElement = parts.toasts.element;
    stops.push(joinModals(toastsElement, this.#root));

    frame.setAttribute("data-chlorofil-workspace", "");
    setStyle(frame, dragStyleOf(this.#options.chrome));
    stops.push(followEmptyTenant(frame, workspaces, registry, strings));

    let bell: { readonly model: InboxModel; readonly part: Part } | null = null;
    const leading = h("div", {
      slot: "leading",
      class: "flex min-w-0 max-w-max flex-[1_1_24rem] items-center gap-3",
    });
    const trailing = h("div", { slot: "trailing", class: "flex shrink-0 items-center gap-3" });
    const arrange = (shellLayout: ShellLayout) => {
      frame.className = shellRoot[shellLayout];
      frame.setAttribute("data-shell-layout", shellLayout);
      if (shellLayout === "cards") {
        path.className = "min-w-0 overflow-hidden";
        leading.replaceChildren(toggle, barSeparator(), path, barSeparator());
        trailing.replaceChildren(barSeparator(), ...(bell ? [bell.part.element] : []), menu);
        stage.replaceChildren(leading, trailing, ...banner.nodes());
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
          ...banner.nodes(),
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
      const { model } = inbox.snapshot();
      if (bell?.model === model) return;
      bell?.part.dispose();
      bell = model ? { model, part: inboxBell(model, registry, strings, iconResolver) } : null;
      arrange(selectShellLayout(store.getState(), layout));
    };
    stops.push(inbox.subscribe(drawBell), inbox.start(), () => bell?.part.dispose());
    stops.push(
      drawShellDialogs(shell, frame, (id) => stage.viewHost(id)),
      watch(
        store,
        (state) => selectShellLayout(state, layout),
        (next) => {
          arrange(next);
          if (!nothingFocused()) return;
          menu.querySelector<HTMLElement>(`[${WORKSPACE_MENU_BUTTON_ATTR}]`)?.focus();
        },
      ),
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
