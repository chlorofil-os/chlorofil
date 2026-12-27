import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import {
  type CardNode,
  type CardTypeDef,
  type FullContext,
  type CardView,
  type IconContext,
  cardTypeStatus,
  type ContextBySize,
  type Disposable,
  type IconRef,
  getCardType,
  type Lazy,
  type LayoutSpec,
  messageOf,
  type RecommendedAction,
  type ThumbnailContext,
  type TileBox,
  type ResolvedTile,
} from "@/core";
import { fromReact } from "@/adapters/react";
import {
  InvalidDataFull,
  InvalidDataThumbnail,
  UnknownTypeFull,
  UnknownTypeThumbnail,
} from "./fallbacks";
import { Button, IconButton } from "@/components/ui";
import {
  useAppBridges,
  usePageHolds,
  useActivityFeed,
  useAssistantBridge,
  useCommandRegistry,
  useErrorHook,
  useServices,
  useUiCall,
  useWorkspace,
  useWorkspaceStore,
} from "@/bindings/react";
import { blobAccessOf } from "@/core/browser/blobs";
import { cn } from "@/lib/cn";
import { nothingFocused } from "@/lib/dom";
import { resolveIcon } from "@/components/icons";
import { InlineTile } from "@/components/card/InlineTile";
import { FieldsForm } from "@/components/FieldsForm";
import { useViewPrompts } from "./ViewPrompts";
import {
  type HostSize,
  iconViewOf,
  loadedView,
  loadView,
  mountCardView,
  reportViewError,
  type SizedView,
  viewSourceOf,
} from "@/shell-common/viewMount";
import { wordedViewsOf } from "@/shell-common/wordedViews";
import {
  recommendedIntent,
  recommendedOf,
  recommendedPlacement,
  runRecommended,
} from "@/shell-common/recommended";
import { focusStageHeading } from "@/shell-common/stageHeading";
import { DEFAULT_SHELL_STRINGS, type ShellStrings, typeLabel } from "@/shell-common/strings";
import { tileSpanCell } from "@/shell-common/tiles";

type Views = { readonly [S in HostSize]: SizedView<S> };

/** Fallback views per shell wording: the Unknown type pair and the Invalid data thumbnail. */
interface Fallbacks {
  readonly unknown: Views;
  readonly invalidThumbnail: SizedView<"thumbnail">;
  readonly invalidFull: WeakMap<CardTypeDef, SizedView<"full">>;
}

const fallbacks = new WeakMap<ShellStrings, Fallbacks>();

/** The fallback views worded by `strings`, made once per strings object. */
function fallbacksFor(strings: ShellStrings): Fallbacks {
  let made = fallbacks.get(strings);
  if (!made) {
    made = {
      unknown: {
        thumbnail: fromReact(({ ctx }: { ctx: ThumbnailContext }) => (
          <UnknownTypeThumbnail ctx={ctx} strings={strings} />
        )),
        full: fromReact(({ ctx }: { ctx: FullContext }) => (
          <UnknownTypeFull ctx={ctx} strings={strings} />
        )),
      },
      invalidThumbnail: fromReact(() => <InvalidDataThumbnail strings={strings} />),
      invalidFull: new WeakMap(),
    };
    fallbacks.set(strings, made);
  }
  return made;
}

/** The Invalid data views of `def`'s cards; the full one gets the type's label and default data. */
function invalidViews(def: CardTypeDef, strings: ShellStrings): Views {
  const made = fallbacksFor(strings);
  let full = made.invalidFull.get(def);
  if (!full) {
    const props = { label: typeLabel(strings, def), defaultData: () => def.defaultData(), strings };
    full = fromReact(({ ctx }: { ctx: FullContext }) => <InvalidDataFull ctx={ctx} {...props} />);
    made.invalidFull.set(def, full);
  }
  return { thumbnail: made.invalidThumbnail, full };
}

/**
 * The view a card shows at `size` (spec 02-card-types §2.1): its type's, or the Unknown type or
 * Invalid data one, worded by `strings`; a type with worded views (`registerWordedViews`) shows
 * those.
 */
function viewOf<S extends HostSize>(node: CardNode, size: S, strings: ShellStrings): SizedView<S> {
  const source = viewSourceOf(node, size, strings);
  if (source.kind === "unknown") return fallbacksFor(strings).unknown[size];
  if (source.kind === "invalid") return invalidViews(source.def, strings)[size];
  return source.lazy;
}

/** The view box: fills the frame's body; the container a DOM view gets has the same classes. */
const VIEW_BOX = "flex min-h-0 flex-1 flex-col";

/**
 * A lazy view's module, awaited once per loader and shared by every card of the type; a failed load
 * starts again when `attempt` changes (Reload card, rule 5).
 */
function useView<C>(
  lazy: Lazy<CardView<C>> | undefined,
  attempt = 0,
): CardView<C> | "loading" | Error | undefined {
  const [, setTick] = useState(0);
  const [failed, setFailed] = useState<{ error: Error; lazy: unknown; attempt: number } | null>(
    null,
  );
  const pending = lazy !== undefined && !loadedView(lazy);
  useEffect(() => {
    if (!pending) return;
    let live = true;
    loadView(lazy).then(
      () => {
        if (live) setTick((n) => n + 1);
      },
      (error: unknown) => {
        if (!live) return;
        setFailed({
          error: error instanceof Error ? error : new Error(String(error)),
          lazy,
          attempt,
        });
      },
    );
    return () => {
      live = false;
    };
  }, [lazy, pending, attempt]);
  if (failed && failed.lazy === lazy && failed.attempt === attempt) return failed.error;
  if (lazy === undefined) return undefined;
  return loadedView(lazy) ?? "loading";
}

interface CardViewHostProps {
  readonly node: CardNode;
  /**
   * `settings` mounts the type's `views.settings` (its worded one, if any) with a full context
   * (spec 05-shell §4.4).
   */
  readonly size: HostSize | "settings";
  /**
   * The shell's layout of a set of cards (spec 03-views §3), for `ctx.mountLayout` and
   * `ctx.mountChildGrid` (a grid of the children); absent = the view's layouts render nothing.
   */
  readonly renderLayout?: (spec: LayoutSpec) => ReactNode;
  /** The shell's child icons, for `ctx.mountChildIcons`; `tile` the view's latest `ctx.tile`. */
  readonly renderChildIcons?: (tile: TileBox | undefined) => ReactNode;
  /**
   * A thumbnail in a tile frame: its resolved span (decision 215); the view's `ctx.tile` carries
   * it with the measured view box. Absent = no `ctx.tile`.
   */
  readonly tile?: ResolvedTile;
  /** Full size: the type's `recommendedActions` above the view, unless it opts out (DS §3.9). */
  readonly recommended?: boolean;
  /** The render-failure wording (spec 05-shell §1.2 `strings`). */
  readonly strings?: ShellStrings;
  readonly className?: string;
}

/**
 * The one component that owns a card view's container (spec 03-views §1): resolves the view (a lazy
 * one shows the DS skeleton meanwhile), runs the shared mount loop (shell-common/viewMount.ts
 * `mountCardView`: a fresh container per mount, the context from core, updates, unmount and closing
 * the context) from a layout effect, and shows "This card failed to render" with Reload card when
 * it throws (rule 5). `mount` and `update` land in a microtask after the commit that created the
 * container, and `unmount` in one after the commit that removed it; never during a React render or
 * commit, so a view's own framework (a `fromReact` root) can render and unmount synchronously.
 * Mounts and updates land before paint. `ctx.mountLayout` (`ctx.mountChildGrid` too),
 * `ctx.mountChildIcons`, `ctx.renderTile` and `ctx.mountFields` portal the shell's layout, icons,
 * inline tile or field form into the element the view hands over. `ctx.confirm` and `ctx.pick` show
 * the shell's confirmation and picker (`useViewPrompts`), and `ctx.holdPage` holds on the mount's
 * page holds (spec 03-views §1.7, 05-shell §1.5). With `recommended`, the type's recommended
 * actions (DS §3.9), built from the same context the view gets: centred under the view when the
 * card is empty (no children, but it may hold some), else a dismissable strip above it.
 */
export function CardViewHost({ node, size, recommended, ...rest }: CardViewHostProps) {
  const strings = rest.strings ?? DEFAULT_SHELL_STRINGS;
  if (size === "settings") {
    const def = cardTypeStatus(node) === "ok" ? getCardType(node.type) : undefined;
    const worded = def && wordedViewsOf(def);
    const settings = (worded ? worded(strings).settings : undefined) ?? def?.views.settings;
    return settings ? <ViewSlot node={node} size="full" lazy={settings} {...rest} /> : null;
  }
  return size === "full" ? (
    <ViewSlot
      node={node}
      size="full"
      lazy={viewOf(node, "full", strings)}
      recommended={!!recommended && cardTypeStatus(node) === "ok"}
      {...rest}
    />
  ) : (
    <ViewSlot node={node} size="thumbnail" lazy={viewOf(node, "thumbnail", strings)} {...rest} />
  );
}

/** An icon view gets no child grid or icons; the context's mounts are never called. */
const NO_CHILDREN: Disposable = { unmount: () => undefined };

/**
 * A type's own icon view (spec 02-card-types §2.1 `views.icon`, spec 03-views §1) inside the icon
 * tile, through the same mount loop as the other sizes, into a container `data-size="icon"` with
 * the classes of the shell's default icon (`className`). `fallback`, the shell's default icon,
 * shows instead when the type has no icon view, while a lazy one loads, and in place of one that
 * fails: the 72px cell has no room for the render-failure message (rule 5); the failure still
 * reaches `onError`.
 */
export function IconViewHost({
  node,
  className,
  fallback,
}: {
  node: CardNode;
  className: string;
  fallback: ReactNode;
}) {
  const lazy = iconViewOf(node);
  const view = useView(lazy);
  const store = useWorkspaceStore();
  const onViewError = useErrorHook();
  const loadFailed = view instanceof Error ? view : null;
  useEffect(() => {
    if (loadFailed) reportViewError({ store, onViewError }, loadFailed, node.id, "icon");
  }, [loadFailed, store, onViewError, node.id]);
  const [failed, setFailed] = useState(false);
  const onError = useCallback(() => setFailed(true), []);
  if (!view || view === "loading" || view instanceof Error || failed) return fallback;
  return <MountedIcon node={node} view={view} className={className} onError={onError} />;
}

function MountedIcon({
  node,
  view,
  className,
  onError,
}: {
  node: CardNode;
  view: CardView<IconContext>;
  className: string;
  onError: () => void;
}) {
  const store = useWorkspaceStore();
  const registry = useCommandRegistry();
  const onViewError = useErrorHook();
  const boxRef = useRef<HTMLSpanElement>(null);
  const id = node.id;
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    return mountCardView({
      host: {
        store,
        registry,
        dev: import.meta.env.DEV,
        ...(onViewError ? { onViewError } : {}),
        mountLayout: () => NO_CHILDREN,
        mountChildIcons: () => NO_CHILDREN,
      },
      id,
      size: "icon",
      view,
      box,
      className,
      onError,
    });
  }, [store, registry, onViewError, id, view, className, onError]);
  return <span ref={boxRef} className="contents" />;
}

interface SlotProps<S extends HostSize> extends Omit<CardViewHostProps, "size"> {
  readonly size: S;
  readonly lazy: SizedView<S>;
}

function ViewSlot<S extends HostSize>({
  lazy,
  strings = DEFAULT_SHELL_STRINGS,
  ...rest
}: SlotProps<S>) {
  const [attempt, setAttempt] = useState(0);
  const view = useView(lazy, attempt);
  const store = useWorkspaceStore();
  const onViewError = useErrorHook();
  const loadFailed = view instanceof Error ? view : null;
  useEffect(() => {
    if (loadFailed) reportViewError({ store, onViewError }, loadFailed, rest.node.id, rest.size);
  }, [loadFailed, store, onViewError, rest.node.id, rest.size]);
  const [failure, setFailure] = useState<unknown>(null);
  const onError = useCallback((error: unknown) => setFailure(() => error), []);
  const problem = view instanceof Error ? view : failure;
  if (problem !== null) {
    return (
      <RenderFailure
        error={problem}
        strings={strings}
        onReload={() => {
          setFailure(null);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  if (view === "loading") {
    return <div aria-hidden="true" className="min-h-16 flex-1 animate-pulse rounded-md bg-muted" />;
  }
  if (!view || view instanceof Error) return null;
  return <MountedView key={attempt} view={view} onError={onError} strings={strings} {...rest} />;
}

interface MountedProps<S extends HostSize> extends Omit<SlotProps<S>, "lazy"> {
  readonly view: CardView<ContextBySize[S]>;
  readonly onError: (error: unknown) => void;
}

/** A shell element portalled into an element a view handed over. */
interface Portal<T> {
  readonly key: number;
  readonly el: HTMLElement;
  readonly what: T;
}

/** An icon `ctx.mountIcon` asked for (decision 220): which, at what size. */
interface DrawnIcon {
  readonly icon: IconRef;
  readonly px: number;
}

let portalKeys = 0;

function MountedView<S extends HostSize>({
  node,
  size,
  view,
  onError,
  renderLayout,
  renderChildIcons,
  recommended = false,
  strings = DEFAULT_SHELL_STRINGS,
  className,
  tile,
}: MountedProps<S>) {
  const store = useWorkspaceStore();
  const registry = useCommandRegistry();
  const apps = useAppBridges();
  const assistant = useAssistantBridge();
  const activity = useActivityFeed();
  const services = useServices();
  const blobs = useMemo(() => services && blobAccessOf(services.blobs), [services]);
  const holds = usePageHolds();
  const prompts = useViewPrompts(strings);
  const onViewError = useErrorHook();
  const boxRef = useRef<HTMLDivElement>(null);
  const [layouts, setLayouts] = useState<readonly Portal<LayoutSpec>[]>([]);
  const [tiles, setTiles] = useState<readonly Portal<string>[]>([]);
  const [forms, setForms] = useState<readonly Portal<null>[]>([]);
  const [drawnIcons, setDrawnIcons] = useState<readonly Portal<DrawnIcon>[]>([]);
  const [icons, setIcons] = useState<HTMLElement | null>(null);
  const [shownCtx, setShownCtx] = useState<FullContext | null>(null);
  const [tileBox, setTileBox] = useState<TileBox | undefined>(undefined);
  const [spanCell] = useState(() => (tile ? tileSpanCell(tile) : undefined));
  const id = node.id;
  const cols = tile?.cols;
  const rows = tile?.rows;
  const shape = tile?.shape;
  const breakpoint = tile?.breakpoint;
  useLayoutEffect(() => {
    if (cols !== undefined && rows !== undefined) {
      spanCell?.set({
        cols,
        rows,
        ...(shape ? { shape } : {}),
        ...(breakpoint ? { breakpoint } : {}),
      });
    }
  }, [spanCell, cols, rows, shape, breakpoint]);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const slot =
      (set: (update: (current: HTMLElement | null) => HTMLElement | null) => void) =>
      (el: HTMLElement): Disposable => {
        set(() => el);
        return { unmount: () => set((current) => (current === el ? null : current)) };
      };
    const many =
      <T,>(set: (update: (list: readonly Portal<T>[]) => readonly Portal<T>[]) => void) =>
      (el: HTMLElement, what: T): Disposable => {
        const key = (portalKeys += 1);
        set((list) => [...list, { key, el, what }]);
        return { unmount: () => set((list) => list.filter((p) => p.key !== key)) };
      };
    return mountCardView({
      host: {
        store,
        registry,
        dev: import.meta.env.DEV,
        app: apps,
        assistant,
        activity,
        ...(blobs ? { blobs } : {}),
        ...(onViewError ? { onViewError } : {}),
        mountLayout: many(setLayouts),
        mountChildIcons: slot(setIcons),
        renderTile: many(setTiles),
        mountIcon: (el: HTMLElement, icon: IconRef, px: number) =>
          many(setDrawnIcons)(el, { icon, px }),
        mountFields: (el: HTMLElement) => many(setForms)(el, null),
        confirm: prompts.confirm,
        pick: prompts.pick,
        hold: holds.hold,
      },
      id,
      size,
      view,
      box,
      className: VIEW_BOX,
      onError,
      ...(spanCell ? { tile: spanCell } : {}),
      onContext: (ctx: ContextBySize[S]) => {
        if (ctx.size === "full" && recommended) setShownCtx(ctx);
        if (ctx.size === "thumbnail") setTileBox(ctx.tile);
      },
    });
  }, [
    store,
    registry,
    apps,
    assistant,
    activity,
    blobs,
    holds,
    prompts.confirm,
    prompts.pick,
    onViewError,
    id,
    size,
    view,
    onError,
    recommended,
    spanCell,
  ]);

  const actions = useMemo(
    () => (recommended && shownCtx ? recommendedOf(shownCtx, strings) : []),
    [recommended, shownCtx, strings],
  );
  const dismissed = useWorkspace((state) => state.ui.dismissedActions?.includes(id) === true);
  const empty = !!shownCtx && recommendedPlacement(shownCtx, actions) === "empty";
  const box = (
    <div ref={boxRef} className={cn(empty ? "flex min-h-0 flex-col" : VIEW_BOX, className)}>
      {renderLayout
        ? layouts.map((p) => createPortal(renderLayout(p.what), p.el, String(p.key)))
        : null}
      {icons && renderChildIcons ? createPortal(renderChildIcons(tileBox), icons) : null}
      {tiles.map((p) =>
        createPortal(<InlineTile id={p.what} strings={strings} />, p.el, String(p.key)),
      )}
      {forms.map((p) =>
        createPortal(<FieldsForm cardId={id} strings={strings} />, p.el, String(p.key)),
      )}
      {drawnIcons.map((p) => {
        const Icon = resolveIcon(p.what.icon);
        return createPortal(
          <Icon size={p.what.px} aria-hidden="true" className="shrink-0" />,
          p.el,
          String(p.key),
        );
      })}
    </div>
  );
  const content = !recommended ? (
    box
  ) : (
    <div className={cn("flex min-h-0 flex-1 flex-col", empty && "justify-center")}>
      {shownCtx && actions.length > 0 && !empty && !dismissed ? (
        <RecommendedActions ctx={shownCtx} actions={actions} strings={strings} placement="strip" />
      ) : null}
      {box}
      {shownCtx && empty ? (
        <RecommendedActions ctx={shownCtx} actions={actions} strings={strings} placement="empty" />
      ) : null}
    </div>
  );
  return (
    <>
      {content}
      {prompts.element}
    </>
  );
}

/**
 * Recommended actions (DS §3.9) as buttons, the first primary unless it says otherwise, wrapping;
 * each runs its `onClick`, or makes its `tool` call with caller `ui`. `empty`: centred under the
 * view's empty-state copy. `strip`: at the top of a populated full view, with a dismiss button
 * (`ui.actions.dismiss`, kept per card in `ui`). A refused action shows its reason (in the app's
 * words, `strings.refusals`) in a polite live line under them.
 */
function RecommendedActions({
  ctx,
  actions,
  strings,
  placement,
}: {
  ctx: FullContext;
  actions: readonly RecommendedAction[];
  strings: ShellStrings;
  placement: "empty" | "strip";
}) {
  const call = useUiCall();
  const registry = useCommandRegistry();
  const [refusal, setRefusal] = useState("");
  const strip = placement === "strip";
  return (
    <div
      data-recommended-actions={placement}
      className={cn("flex shrink-0 flex-col gap-2", strip ? "mb-4" : "items-center px-6 pb-6")}
    >
      <div className="flex items-start gap-2">
        <div
          role="group"
          aria-label={strings.suggestedActions}
          className={cn("flex flex-wrap gap-2", !strip && "justify-center")}
        >
          {actions.map((action, i) => {
            const Icon = resolveIcon(action.icon);
            return (
              <Button
                key={action.label}
                variant={recommendedIntent(action, i)}
                onClick={() => {
                  setRefusal("");
                  void runRecommended(registry, strings, ctx, action).then(setRefusal);
                }}
                className="inline-flex items-center gap-1.5"
              >
                <Icon size={16} aria-hidden="true" />
                {action.label}
              </Button>
            );
          })}
        </div>
        {strip ? (
          <IconButton
            icon={X}
            label={strings.dismissSuggestions}
            className="ml-auto shrink-0"
            onClick={() => {
              void call("ui.actions.dismiss", { cardId: ctx.id });
              requestAnimationFrame(() => {
                if (nothingFocused()) focusStageHeading();
              });
            }}
          />
        ) : null}
      </div>
      <p aria-live="polite" className="text-sm text-destructive empty:hidden">
        {refusal}
      </p>
    </div>
  );
}

/** `strings.renderFailed`, the message, and `strings.reload` (a fresh mount). */
function RenderFailure({
  error,
  strings,
  onReload,
}: {
  error: unknown;
  strings: ShellStrings;
  onReload: () => void;
}) {
  const message = messageOf(error);
  return (
    <div
      role="alert"
      className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-4 text-center text-sm"
    >
      <p className="font-medium text-destructive">{strings.renderFailed}</p>
      <p className="max-w-prose break-words text-muted-foreground">{message}</p>
      <Button onClick={onReload}>{strings.reload}</Button>
    </div>
  );
}
