/**
 * The one component that owns a card view's container (spec 03-views §1): it resolves the view or
 * the notice in its place, runs the shared mount loop on its box, and shows "This card failed to
 * render" when the view throws. What the view mounts through its context (`layout` and `icons` are
 * the parent's render props) is moved into the elements it handed over (dom.tsx `MovedInto`). Full
 * size with `recommended`: the type's recommended actions, centred under an empty card, else a
 * dismissable strip above it.
 *
 * @jsxImportSource solid-js
 */
import {
  createMemo,
  createSignal,
  createUniqueId,
  For,
  type JSX,
  Match,
  Show,
  Switch,
  untrack,
} from "solid-js";
import { type CardNode, type LayoutSpec, messageOf, type TileBox, type TileSpan } from "@/core";
import { cn } from "@/lib/cn";
import { buttonBase, buttonVariant } from "@/shell-common/classes";
import { pickEntries, VIEW_BOX, viewNotice } from "@/shell-common/cardViewParts";
import { invalidDataView } from "@/shell-common/invalidData";
import { type HostSize, viewSourceOf } from "@/shell-common/viewMount";
import { confirmShown, pickLabelOf, selectedPickKey } from "@/shell-common/viewPrompts";
import { Keyed, MovedInto } from "./dom";
import { cardTypesAccessor } from "./reactive";
import type { SolidShell } from "./shell";
import { useLoadedView, useMountedView, useRecommended } from "./views";
import { ConfirmDialog } from "./ConfirmDialog";
import { FieldsForm } from "./FieldsForm";
import { Icon } from "./Icon";
import { InlineTile } from "./InlineTile";
import { PopupMenu } from "./PopupMenu";
import { RecommendedActions } from "./RecommendedActions";

export function CardView(props: {
  shell: SolidShell;
  node: CardNode;
  size: HostSize;
  tile?: TileSpan | undefined;
  recommended?: boolean | undefined;
  layout?: ((spec: LayoutSpec) => JSX.Element) | undefined;
  icons?: ((box: () => TileBox | undefined) => JSX.Element) | undefined;
}): JSX.Element {
  const { shell } = props;
  const size = untrack(() => props.size);
  const { strings } = shell.context.config;
  const revision = cardTypesAccessor();
  const source = createMemo(
    () => {
      revision();
      return viewSourceOf(props.node, size, strings);
    },
    undefined,
    {
      equals: (a, b) =>
        a === b ||
        (a.kind === b.kind &&
          (a.kind === "view" && b.kind === "view"
            ? a.lazy === b.lazy
            : a.kind === "invalid" && b.kind === "invalid"
              ? a.def === b.def
              : true)),
    },
  );
  const [attempt, setAttempt] = createSignal(0);
  const loaded = useLoadedView(
    shell,
    () => {
      const at = source();
      return at.kind === "view" ? at.lazy : undefined;
    },
    () => ({ id: props.node.id, size }),
    attempt,
  );
  const [thrown, setThrown] = createSignal<{ readonly error: unknown } | null>(null);
  const failure = createMemo(() => {
    const now = loaded();
    return thrown() ?? (now instanceof Error ? { error: now } : null);
  });
  const [box, setBox] = createSignal<HTMLElement>();
  const withActions = untrack(() => props.recommended === true) && size === "full";
  const mounted = useMountedView({
    shell,
    box,
    id: () => props.node.id,
    size,
    view: () => {
      const at = source();
      if (at.kind === "invalid" && size === "full") {
        return invalidDataView(at.def, strings, shell.iconResolver);
      }
      const view = loaded();
      return view && view !== "loading" && !(view instanceof Error) ? view : undefined;
    },
    ...(untrack(() => props.tile) ? { tile: () => props.tile } : {}),
    recommended: withActions,
    onError: (error: unknown) => {
      setThrown({ error });
    },
  });
  const suggested = useRecommended(
    shell,
    untrack(() => props.node.id),
    mounted.shown,
  );
  const placement = createMemo(() => (withActions ? suggested.placement() : null));
  const empty = () => placement() === "empty";
  const notice = createMemo(() => viewNotice(source(), props.node.type, size, strings));
  const pickMenuId = `${createUniqueId()}-pick`;
  const pickClosed = (reason: string) => {
    if (reason !== "select") mounted.pickAsk()?.answer(null);
  };
  const reload = () => {
    setThrown(null);
    setAttempt((n) => n + 1);
  };
  const stateKind = createMemo(() => {
    if (failure()) return "failure";
    if (notice()) return "notice";
    if (loaded() === "loading") return "loading";
    if (withActions) return "actions";
    return "box";
  });
  return (
    <>
      <Switch>
        <Match when={stateKind() === "failure"}>
          {
            <div
              role="alert"
              class="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-4 text-center text-sm"
            >
              <p class="font-medium text-destructive">{strings.renderFailed}</p>
              <p class="max-w-prose break-words text-muted-foreground">
                {messageOf(failure()?.error)}
              </p>
              <button
                type="button"
                class={cn(buttonBase, buttonVariant.secondary)}
                on:click={reload}
              >
                {strings.reload}
              </button>
            </div>
          }
        </Match>
        <Match when={stateKind() === "notice" ? notice() : null}>
          {(shown) => (
            <div
              data-chlorofil-card={props.node.id}
              data-size={size}
              class={cn(
                VIEW_BOX,
                "items-center justify-center gap-2 text-center",
                size === "full" ? "p-6" : "p-2",
              )}
            >
              <Icon
                icon={{ name: shown().icon }}
                px={size === "full" ? 32 : 20}
                iconClass={shown().tone}
                resolver={shell.iconResolver}
              />
              <p class={cn("font-medium", shown().tone)}>{shown().title}</p>
              <Show when={shown().body}>
                <p class="max-w-prose text-sm text-muted-foreground">{shown().body}</p>
              </Show>
            </div>
          )}
        </Match>
        <Match when={stateKind() === "loading"}>
          <div aria-hidden="true" class="min-h-16 flex-1 animate-pulse rounded-md bg-muted" />
        </Match>
        <Match when={stateKind() === "actions"}>
          <div class={cn("flex min-h-0 flex-1 flex-col", empty() && "justify-center")}>
            <Show when={placement() === "strip" && !suggested.dismissed ? mounted.shown() : null}>
              {(ctx) => (
                <RecommendedActions
                  shell={shell}
                  ctx={ctx()}
                  actions={suggested.actions()}
                  placement="strip"
                />
              )}
            </Show>
            <div ref={setBox} class={empty() ? "flex min-h-0 flex-col" : VIEW_BOX} />
            <Show when={empty() ? mounted.shown() : null}>
              {(ctx) => (
                <RecommendedActions
                  shell={shell}
                  ctx={ctx()}
                  actions={suggested.actions()}
                  placement="empty"
                />
              )}
            </Show>
          </div>
        </Match>
        <Match when={stateKind() === "box"}>
          <div ref={setBox} class={VIEW_BOX} />
        </Match>
      </Switch>
      <For each={mounted.layouts()}>
        {(entry) => <MovedInto target={entry.el}>{props.layout?.(entry.what)}</MovedInto>}
      </For>
      <For each={mounted.tiles()}>
        {(entry) => (
          <MovedInto target={entry.el}>
            <InlineTile shell={shell} id={entry.what} />
          </MovedInto>
        )}
      </For>
      <For each={mounted.forms()}>
        {(entry) => (
          <MovedInto target={entry.el}>
            <FieldsForm shell={shell} cardId={props.node.id} />
          </MovedInto>
        )}
      </For>
      <Show when={mounted.confirmAsk()}>
        {(ask) => (
          <Keyed key={ask().key}>
            {() => {
              const shown = confirmShown(strings, ask().request);
              return (
                <ConfirmDialog
                  title={shown.title}
                  message={shown.message}
                  confirmLabel={shown.confirmLabel}
                  cancelLabel={shown.cancelLabel}
                  destructive={shown.destructive}
                  onConfirm={() => {
                    ask().answer(true);
                  }}
                  onCancel={() => {
                    ask().answer(false);
                  }}
                />
              );
            }}
          </Keyed>
        )}
      </Show>
      <Show when={mounted.pickAsk()}>
        {(ask) => {
          const current = ask();
          return (
            <Keyed key={current.key}>
              {() => (
                <PopupMenu
                  id={pickMenuId}
                  label={pickLabelOf(strings, current.options)}
                  entries={pickEntries(mounted.pickAsk())}
                  anchor={current.anchor}
                  initialKey={selectedPickKey(current.options)}
                  opener={current.anchor}
                  resolver={shell.iconResolver}
                  onClose={pickClosed}
                />
              )}
            </Keyed>
          );
        }}
      </Show>
      <Show when={mounted.icons()}>
        {(target) => {
          const content = untrack(() => props.icons?.(mounted.tileBox));
          return <MovedInto target={target()}>{content}</MovedInto>;
        }}
      </Show>
    </>
  );
}
