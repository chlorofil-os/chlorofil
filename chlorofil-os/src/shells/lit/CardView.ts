/**
 * The one element that owns a card view's container (spec 03-views §1), `<chlorofil-lit-view>`,
 * as the Solid shell's `CardView`: resolves the view (its type's, worded, or the Unknown type /
 * Invalid data notice; a lazy one shows the DS skeleton meanwhile, `LazyView`; at full size invalid
 * data is shell-common's `invalidDataView`, mounted as the card's view), runs the shared mount loop
 * (`mountCardView`) on its box after the box has rendered, and shows "This card failed to render"
 * with Reload card when it throws (rule 5). The layouts a view mounts (`ctx.mountLayout`) and its
 * child icons (`ctx.mountChildIcons`) are the template functions `layout` and `icons`, moved into
 * the elements the view handed over (element.ts `movedInto`), as are its reference tokens' inline
 * tiles (`ctx.renderTile`, `<chlorofil-lit-inline-tile>`); its runtime fields form
 * (`ctx.mountFields`) is FieldsForm.ts `fieldsFormInto`'s. Full size with `recommended`: the type's
 * recommended actions (DS §3.9), centred under an empty card, else a dismissable strip above it.
 * The view's `ctx.confirm` and `ctx.pick` (spec 03-views §1.7, decision 195) are the mount's open
 * prompts (shell-common/viewPrompts.ts), drawn as the shell's confirmation and a popup menu of
 * `menuitemradio` items under the anchor. A move keeps the view mounted: the
 * stop on a disconnect waits a microtask and is dropped when the element is connected again.
 */
import {
  html,
  nothing,
  type PropertyDeclarations,
  type PropertyValues,
  type TemplateResult,
} from "lit";
import { keyed } from "lit/directives/keyed.js";
import { ref } from "lit/directives/ref.js";
import { repeat } from "lit/directives/repeat.js";
import {
  type CardId,
  type CardNode,
  type CardView,
  type ConfirmOptions,
  type ContextBySize,
  type Disposable,
  type FullContext,
  type LayoutSpec,
  messageOf,
  type PickOptions,
  type PickValue,
  type RecommendedAction,
  type TileBox,
  type TileSpan,
} from "@/core";
import { cn } from "@/lib/cn";
import { buttonBase, buttonVariant } from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import { invalidDataView } from "@/shell-common/invalidData";
import type { MenuEntry } from "@/shell-common/menuEntries";
import { recommendedOf, recommendedPlacement } from "@/shell-common/recommended";
import {
  confirmShown,
  createPromptSlot,
  pickKey,
  pickLabelOf,
  selectedPickKey,
} from "@/shell-common/viewPrompts";
import { WorkspaceController } from "@/bindings/lit";
import { tileSpanCell, type ValueCell } from "@/shell-common/tiles";
import {
  type HostSize,
  mountCardView,
  viewSourceOf,
  type ViewSource,
} from "@/shell-common/viewMount";
import { confirmDialog } from "./dialogState";
import { icon, movedInto, ShellElement, uniqueId } from "./element";
import { fieldsFormInto } from "./FieldsForm";
import type { LitModalDialog } from "./ModalDialog";
import { popupMenu } from "./menu";
import { CardTypesRevision } from "./reactive";
import type { LitShell } from "./shell";
import { LazyView } from "./views";

/** The view box: fills the frame's body; the container a DOM view gets has the same classes. */
export const VIEW_BOX = "flex min-h-0 flex-1 flex-col";

/** A shell element moved into an element a view handed over. */
interface Portal<T = LayoutSpec> {
  readonly key: number;
  readonly el: HTMLElement;
  readonly what: T;
}

/** An open `ctx.confirm`: its key, request and the function that answers it. */
interface ConfirmAsk {
  readonly key: number;
  readonly request: ConfirmOptions;
  readonly answer: (yes: boolean) => void;
}

/** An open `ctx.pick`: its key, anchor, options and the function that answers it. */
interface PickAsk {
  readonly key: number;
  readonly anchor: HTMLElement;
  readonly options: PickOptions;
  readonly answer: (value: PickValue | null) => void;
}

let portalKeys = 0;

/** Whether two view sources show the same thing (the Solid shell's memo equality). */
function sameSource(a: ViewSource<HostSize>, b: ViewSource<HostSize>): boolean {
  if (a === b) return true;
  if (a.kind === "view" && b.kind === "view") return a.lazy === b.lazy;
  if (a.kind === "invalid" && b.kind === "invalid") return a.def === b.def;
  return a.kind === b.kind;
}

/** Whether two tile boxes are equal. */
function sameBox(a: TileBox | undefined, b: TileBox | undefined): boolean {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.cols === b.cols &&
      a.rows === b.rows &&
      a.width === b.width &&
      a.height === b.height)
  );
}

export class LitCardView extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    node: { attribute: false },
    size: {},
    tile: {
      attribute: false,
      hasChanged: (a?: TileSpan, b?: TileSpan) => a?.cols !== b?.cols || a?.rows !== b?.rows,
    },
    recommended: { type: Boolean },
    layout: { attribute: false },
    icons: { attribute: false },
    thrown: { state: true },
    layouts: { state: true },
    tiles: { state: true },
    shown: { state: true },
    confirmAsk: { state: true },
    pickAsk: { state: true },
    iconTarget: { state: true },
    tileBox: { state: true, hasChanged: (a?: TileBox, b?: TileBox) => !sameBox(a, b) },
  };

  declare shell: LitShell;
  declare node: CardNode;
  declare size: HostSize;
  declare tile: TileSpan | undefined;
  declare recommended: boolean;
  declare layout: ((spec: LayoutSpec) => unknown) | undefined;
  declare icons: ((box: TileBox | undefined) => unknown) | undefined;
  declare thrown: { readonly error: unknown } | null;
  declare layouts: readonly Portal[];
  declare tiles: readonly Portal<CardId>[];
  declare shown: FullContext | null;
  declare confirmAsk: ConfirmAsk | null;
  declare pickAsk: PickAsk | null;
  private dismissed: WorkspaceController<boolean> | undefined;
  private actionsFor: { ctx: FullContext; actions: readonly RecommendedAction[] } | undefined;
  private readonly confirms = createPromptSlot(false);
  private readonly picks = createPromptSlot<PickValue | null>(null);
  private readonly pickMenuId = `${uniqueId()}-pick`;
  declare iconTarget: HTMLElement | null;
  declare tileBox: TileBox | undefined;
  private source: ViewSource<HostSize> | undefined;
  private readonly lazy = new LazyView(this);
  private box: HTMLElement | undefined;
  private spanCell: ValueCell<TileSpan> | undefined;
  private mounted: { box: HTMLElement; id: string; view: object; stop: () => void } | undefined;
  private parked = false;

  constructor() {
    super();
    this.size = "thumbnail";
    this.recommended = false;
    this.thrown = null;
    this.layouts = [];
    this.tiles = [];
    this.shown = null;
    this.confirmAsk = null;
    this.pickAsk = null;
    this.iconTarget = null;
    this.tileBox = undefined;
    new CardTypesRevision(this);
  }

  override connectedCallback(): void {
    if (this.recommended && this.size === "full") {
      this.dismissed ??= new WorkspaceController(
        this,
        this.shell.context.store,
        (state) => state.ui.dismissedActions?.includes(this.node.id) === true,
      );
    }
    super.connectedCallback();
    this.parked = false;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.parked = true;
    queueMicrotask(() => {
      if (this.parked) this.unmountView();
    });
  }

  private unmountView(): void {
    this.mounted?.stop();
    this.mounted = undefined;
    if (this.isConnected) this.requestUpdate();
  }

  private readonly setBox = (el: Element | undefined) => {
    const next = el instanceof HTMLElement ? el : undefined;
    this.box = next;
  };

  private readonly reload = () => {
    this.thrown = null;
    this.lazy.retry();
  };

  private readonly mountLayout = (el: HTMLElement, what: LayoutSpec): Disposable => {
    const key = (portalKeys += 1);
    this.layouts = [...this.layouts, { key, el, what }];
    return {
      unmount: () => {
        this.layouts = this.layouts.filter((p) => p.key !== key);
      },
    };
  };

  private readonly renderTile = (el: HTMLElement, what: CardId): Disposable => {
    const key = (portalKeys += 1);
    this.tiles = [...this.tiles, { key, el, what }];
    return {
      unmount: () => {
        this.tiles = this.tiles.filter((p) => p.key !== key);
      },
    };
  };

  private readonly confirm = (request: ConfirmOptions, signal: AbortSignal) =>
    this.confirms.open(signal, (answer) => {
      const ask = { key: (portalKeys += 1), request, answer };
      this.confirmAsk = ask;
      return () => {
        if (this.confirmAsk === ask) this.confirmAsk = null;
      };
    });

  private readonly pick = (anchor: HTMLElement, options: PickOptions, signal: AbortSignal) =>
    this.picks.open(signal, (answer) => {
      const ask = { key: (portalKeys += 1), anchor, options, answer };
      this.pickAsk = ask;
      return () => {
        if (this.pickAsk === ask) this.pickAsk = null;
      };
    });

  /** The recommended actions of the full view's latest context, made once per context. */
  private actionsOf(ctx: FullContext): readonly RecommendedAction[] {
    if (this.actionsFor?.ctx !== ctx) {
      this.actionsFor = { ctx, actions: recommendedOf(ctx, this.shell.context.config.strings) };
    }
    return this.actionsFor.actions;
  }

  private readonly mountChildIcons = (el: HTMLElement): Disposable => {
    this.iconTarget = el;
    return {
      unmount: () => {
        if (this.iconTarget === el) this.iconTarget = null;
      },
    };
  };

  /** The view mounted now: the type's loaded view, or the invalid-data view at full size. */
  private viewOf(source: ViewSource<HostSize>): CardView<ContextBySize[HostSize]> | undefined {
    const { strings } = this.shell.context.config;
    if (source.kind === "invalid" && this.size === "full") {
      return invalidDataView(source.def, strings, this.shell.iconResolver);
    }
    const view = this.lazy.value;
    return view && view !== "loading" && !(view instanceof Error) ? view : undefined;
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has("confirmAsk") && changed.get("confirmAsk") && !this.confirmAsk) {
      const play = this.querySelector<LitModalDialog>(":scope > chlorofil-lit-modal")?.leave();
      if (play) void this.updateComplete.then(play);
    }
    const { strings } = this.shell.context.config;
    const next = viewSourceOf(this.node, this.size, strings);
    if (!this.source || !sameSource(this.source, next)) this.source = next;
    this.lazy.follow(
      this.source.kind === "view" ? this.source.lazy : undefined,
      this.shell,
      this.node.id,
      this.size,
    );
    if (this.tile) {
      if (this.spanCell) this.spanCell.set(this.tile);
      else this.spanCell = tileSpanCell(this.tile);
    }
  }

  protected override updated(): void {
    if (!this.source) return;
    const view = this.invalidView ?? this.viewOf(this.source);
    const box = this.box;
    const id = this.node.id;
    const current = this.mounted;
    if (current && current.box === box && current.id === id && current.view === view) return;
    current?.stop();
    this.mounted = undefined;
    if (!box || !view || this.thrown) return;
    const { store, registry } = this.shell.context;
    const stop = mountCardView({
      host: {
        store,
        registry,
        dev: import.meta.env.DEV,
        ...this.shell.views,
        mountLayout: this.mountLayout,
        mountChildIcons: this.mountChildIcons,
        renderTile: this.renderTile,
        mountFields: (el) => fieldsFormInto(el, this.shell, id),
        confirm: this.confirm,
        pick: this.pick,
      },
      id,
      size: this.size,
      view,
      box,
      className: VIEW_BOX,
      onError: (error: unknown) => {
        this.thrown = { error };
      },
      ...(this.spanCell ? { tile: this.spanCell } : {}),
      onContext: (ctx) => {
        if (ctx.size === "full" && this.recommended) this.shown = ctx;
        if (ctx.size === "thumbnail") this.tileBox = ctx.tile;
      },
    });
    this.mounted = { box, id, view, stop };
  }

  /** The invalid-data view of the current invalid source, made once per source. */
  private get invalidView(): CardView<ContextBySize[HostSize]> | undefined {
    const source = this.source;
    if (source?.kind !== "invalid" || this.size !== "full") return undefined;
    if (this.invalidFor !== source) {
      this.invalidFor = source;
      this.invalidMade = this.viewOf(source);
    }
    return this.invalidMade;
  }

  private invalidFor: ViewSource<HostSize> | undefined;
  private invalidMade: CardView<ContextBySize[HostSize]> | undefined;

  private failureOf(): { readonly error: unknown } | null {
    const loaded = this.lazy.value;
    return this.thrown ?? (loaded instanceof Error ? { error: loaded } : null);
  }

  private body(): TemplateResult {
    const { strings } = this.shell.context.config;
    const size = this.size;
    const failure = this.failureOf();
    if (failure) {
      return html`<div
        role="alert"
        class="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-4 text-center text-sm"
      >
        <p class="font-medium text-destructive">${strings.renderFailed}</p>
        <p class="max-w-prose break-words text-muted-foreground">${messageOf(failure.error)}</p>
        <button
          type="button"
          class=${cn(buttonBase, buttonVariant.secondary)}
          @click=${this.reload}
        >
          ${strings.reload}
        </button>
      </div>`;
    }
    const source = this.source;
    const type = this.node.type;
    const notice =
      source?.kind === "unknown"
        ? {
            icon: "file-question",
            title: fill(strings.unknownTypeTitle, { type }),
            body: size === "full" ? fill(strings.unknownTypeBody, { type }) : "",
            tone: "text-muted-foreground",
          }
        : source?.kind === "invalid" && size !== "full"
          ? {
              icon: "file-warning",
              title: strings.invalidDataTitle,
              body: "",
              tone: "text-destructive",
            }
          : null;
    if (notice) {
      return html`<div
        data-chlorofil-card=${this.node.id}
        data-size=${size}
        class=${cn(
          VIEW_BOX,
          "items-center justify-center gap-2 text-center",
          size === "full" ? "p-6" : "p-2",
        )}
      >
        <span
          aria-hidden="true"
          class="contents"
          ${icon(
            { name: notice.icon },
            size === "full" ? 32 : 20,
            notice.tone,
            this.shell.iconResolver,
          )}
        ></span>
        <p class=${cn("font-medium", notice.tone)}>${notice.title}</p>
        ${notice.body
          ? html`<p class="max-w-prose text-sm text-muted-foreground">${notice.body}</p>`
          : nothing}
      </div>`;
    }
    if (this.lazy.value === "loading") {
      return html`<div
        aria-hidden="true"
        class="min-h-16 flex-1 animate-pulse rounded-md bg-muted"
      ></div>`;
    }
    if (this.recommended && size === "full") {
      const ctx = this.shown;
      const actions = ctx ? this.actionsOf(ctx) : [];
      const placement = ctx ? recommendedPlacement(ctx, actions) : null;
      const empty = placement === "empty";
      const strip = placement === "strip" && !this.dismissed?.value;
      return html`<div class=${cn("flex min-h-0 flex-1 flex-col", empty && "justify-center")}>
        ${strip && ctx
          ? html`<chlorofil-lit-recommended
              .shell=${this.shell}
              .ctx=${ctx}
              .actions=${actions}
              placement="strip"
            ></chlorofil-lit-recommended>`
          : nothing}
        <div ${ref(this.setBox)} class=${empty ? "flex min-h-0 flex-col" : VIEW_BOX}></div>
        ${empty && ctx
          ? html`<chlorofil-lit-recommended
              .shell=${this.shell}
              .ctx=${ctx}
              .actions=${actions}
              placement="empty"
            ></chlorofil-lit-recommended>`
          : nothing}
      </div>`;
    }
    return html`<div ${ref(this.setBox)} class=${VIEW_BOX}></div>`;
  }

  private confirmTemplate(): unknown {
    const ask = this.confirmAsk;
    if (!ask) return nothing;
    const shown = confirmShown(this.shell.context.config.strings, ask.request);
    return keyed(
      ask.key,
      confirmDialog({
        title: shown.title,
        message: shown.message,
        confirmLabel: shown.confirmLabel,
        cancelLabel: shown.cancelLabel,
        destructive: shown.destructive,
        onConfirm: () => {
          ask.answer(true);
        },
        onCancel: () => {
          ask.answer(false);
        },
      }),
    );
  }

  private pickTemplate(): unknown {
    const ask = this.pickAsk;
    if (!ask) return nothing;
    const { strings } = this.shell.context.config;
    const entries: readonly MenuEntry[] = ask.options.items.map((item, i) => ({
      kind: "item",
      key: pickKey(i),
      label: item.label,
      role: "menuitemradio",
      checked: item.value === ask.options.selected,
      ...(item.description ? { description: item.description } : {}),
      ...(item.disabled ? { disabled: true } : {}),
      onSelect: () => {
        ask.answer(item.value);
      },
    }));
    return keyed(
      ask.key,
      popupMenu({
        id: this.pickMenuId,
        label: pickLabelOf(strings, ask.options),
        entries,
        anchor: ask.anchor,
        initialKey: selectedPickKey(ask.options),
        opener: ask.anchor,
        resolver: this.shell.iconResolver,
        onClose: (reason) => {
          if (reason !== "select") ask.answer(null);
        },
      }),
    );
  }

  protected override render(): TemplateResult {
    const target = this.iconTarget;
    return html`${this.body()}
    ${repeat(
      this.layouts,
      (portal) => portal.key,
      (portal) =>
        html`<div class="contents">
          <div class="contents" ${movedInto(portal.el)}>${this.layout?.(portal.what)}</div>
        </div>`,
    )}
    ${repeat(
      this.tiles,
      (portal) => portal.key,
      (portal) =>
        html`<div class="contents">
          <div class="contents" ${movedInto(portal.el)}>
            <chlorofil-lit-inline-tile
              .shell=${this.shell}
              .cardId=${portal.what}
            ></chlorofil-lit-inline-tile>
          </div>
        </div>`,
    )}
    ${this.confirmTemplate()} ${this.pickTemplate()}
    ${target
      ? keyed(
          target,
          html`<div class="contents">
            <div class="contents" ${movedInto(target)}>${this.icons?.(this.tileBox)}</div>
          </div>`,
        )
      : nothing}`;
  }
}
