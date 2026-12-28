<script lang="ts">
  /**
   * The one component that owns a card view's container (spec 03-views §1), as the React shell's
   * `CardViewHost`: resolves the view (its type's, worded, or the Unknown type / Invalid data
   * notice; a lazy one shows the DS skeleton meanwhile; at full size invalid data is
   * shell-common's `invalidDataView`, the stored JSON and "Reset to default", mounted as the card's
   * view), runs the shared mount loop on its box (views.svelte.ts `useMountedView`: a fresh
   * container per mount, the context from core, updates, unmount) and shows "This card failed to
   * render" with Reload card when it throws (rule 5). The layouts a view mounts
   * (`ctx.mountLayout`) and its child icons (`ctx.mountChildIcons`) are the snippets `layout` and
   * `icons`, moved into the elements the view handed over (dom.ts `portal`, inside a wrapper that
   * stays, so no Svelte block ends on a moved node), as are its reference
   * tokens' inline tiles (`ctx.renderTile`, `InlineTile`) and its runtime fields form
   * (`ctx.mountFields`, `FieldsForm`). Full size with `recommended`: the type's
   * recommended actions (DS §3.9), centred under an empty card, else a dismissable strip above it.
   * The view's `ctx.confirm` and `ctx.pick` (spec 03-views §1.7) show the shell's `ConfirmDialog`
   * and a `PopupMenu` of `menuitemradio` items under the anchor.
   */
  import type { Snippet } from "svelte";
  import { type CardNode, type LayoutSpec, messageOf, type TileBox, type TileSpan } from "@/core";
  import { cn } from "@/lib/cn";
  import { buttonBase, buttonVariant } from "@/shell-common/classes";
  import { pickEntries, VIEW_BOX, viewNotice } from "@/shell-common/cardViewParts";
  import { invalidDataView } from "@/shell-common/invalidData";
  import { type HostSize, viewSourceOf } from "@/shell-common/viewMount";
  import { confirmShown, pickLabelOf, selectedPickKey } from "@/shell-common/viewPrompts";
  import { portal } from "./dom";
  import { cardTypesCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import { useLoadedView, useMountedView, useRecommended } from "./views.svelte";
  import ConfirmDialog from "./ConfirmDialog.svelte";
  import FieldsForm from "./FieldsForm.svelte";
  import Icon from "./Icon.svelte";
  import InlineTile from "./InlineTile.svelte";
  import PopupMenu from "./PopupMenu.svelte";
  import RecommendedActions from "./RecommendedActions.svelte";

  let {
    shell,
    node,
    size,
    tile,
    recommended = false,
    layout,
    icons,
  }: {
    shell: SvelteShell;
    node: CardNode;
    size: HostSize;
    tile?: TileSpan | undefined;
    recommended?: boolean;
    layout?: Snippet<[LayoutSpec]>;
    icons?: Snippet<[TileBox | undefined]>;
  } = $props();
  const { strings } = shell.context.config;
  const revision = cardTypesCurrent();
  const source = $derived.by(() => {
    void revision.current;
    return viewSourceOf(node, size, strings);
  });
  let attempt = $state(0);
  const loaded = useLoadedView(
    shell,
    () => (source.kind === "view" ? source.lazy : undefined),
    () => ({ id: node.id, size }),
    () => attempt,
  );
  let thrown: { readonly error: unknown } | null = $state.raw(null);
  const failure = $derived(
    thrown ? thrown : loaded.current instanceof Error ? { error: loaded.current } : null,
  );
  let box: HTMLElement | undefined = $state();
  const withActions = recommended && size === "full";
  const mounted = useMountedView({
    shell,
    box: () => box,
    id: () => node.id,
    size,
    view: () => {
      const at = source;
      if (at.kind === "invalid" && size === "full") {
        return invalidDataView(at.def, strings, shell.iconResolver);
      }
      const view = loaded.current;
      return view && view !== "loading" && !(view instanceof Error) ? view : undefined;
    },
    ...(tile ? { tile: () => tile } : {}),
    recommended: withActions,
    onError: (error: unknown) => {
      thrown = { error };
    },
  });
  const suggested = useRecommended(shell, node.id, () => mounted.shown.current);
  const placement = $derived(withActions ? suggested.placement() : null);
  const empty = $derived(placement === "empty");
  const notice = $derived(viewNotice(source, node.type, size, strings));
  const reload = () => {
    thrown = null;
    attempt += 1;
  };
  const confirming = $derived(
    mounted.confirmAsk.current ? confirmShown(strings, mounted.confirmAsk.current.request) : null,
  );
  const uid = $props.id();
  const pickMenuId = `${uid}-pick`;
  const pickClosed = (reason: string) => {
    if (reason !== "select") mounted.pickAsk.current?.answer(null);
  };
</script>

{#if failure}
  <div
    role="alert"
    class="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-4 text-center text-sm"
  >
    <p class="font-medium text-destructive">{strings.renderFailed}</p>
    <p class="max-w-prose break-words text-muted-foreground">{messageOf(failure.error)}</p>
    <button type="button" class={cn(buttonBase, buttonVariant.secondary)} onclick={reload}>
      {strings.reload}
    </button>
  </div>
{:else if notice}
  <div
    data-chlorofil-card={node.id}
    data-size={size}
    class={cn(
      VIEW_BOX,
      "items-center justify-center gap-2 text-center",
      size === "full" ? "p-6" : "p-2",
    )}
  >
    <Icon
      icon={{ name: notice.icon }}
      px={size === "full" ? 32 : 20}
      iconClass={notice.tone}
      resolver={shell.iconResolver}
    />
    <p class={cn("font-medium", notice.tone)}>{notice.title}</p>
    {#if notice.body}
      <p class="max-w-prose text-sm text-muted-foreground">{notice.body}</p>
    {/if}
  </div>
{:else if loaded.current === "loading"}
  <div aria-hidden="true" class="min-h-16 flex-1 animate-pulse rounded-md bg-muted"></div>
{:else if withActions}
  <div class={cn("flex min-h-0 flex-1 flex-col", empty && "justify-center")}>
    {#if mounted.shown.current && placement === "strip" && !suggested.dismissed}
      <RecommendedActions
        {shell}
        ctx={mounted.shown.current}
        actions={suggested.actions()}
        placement="strip"
      />
    {/if}
    <div bind:this={box} class={empty ? "flex min-h-0 flex-col" : VIEW_BOX}></div>
    {#if mounted.shown.current && empty}
      <RecommendedActions
        {shell}
        ctx={mounted.shown.current}
        actions={suggested.actions()}
        placement="empty"
      />
    {/if}
  </div>
{:else}
  <div bind:this={box} class={VIEW_BOX}></div>
{/if}
{#each mounted.layouts.current as entry (entry.key)}
  <div class="contents">
    <div class="contents" {@attach portal(entry.el)}>{@render layout?.(entry.what)}</div>
  </div>
{/each}
{#each mounted.tiles.current as entry (entry.key)}
  <div class="contents">
    <div class="contents" {@attach portal(entry.el)}><InlineTile {shell} id={entry.what} /></div>
  </div>
{/each}
{#each mounted.forms.current as entry (entry.key)}
  <div class="contents">
    <div class="contents" {@attach portal(entry.el)}><FieldsForm {shell} cardId={node.id} /></div>
  </div>
{/each}
{#if mounted.icons.current}
  {@const target = mounted.icons.current}
  {#key target}
    <div class="contents">
      <div class="contents" {@attach portal(target)}>
        {@render icons?.(mounted.tileBox.current)}
      </div>
    </div>
  {/key}
{/if}
{#if mounted.confirmAsk.current && confirming}
  {#key mounted.confirmAsk.current.key}
    <ConfirmDialog
      title={confirming.title}
      message={confirming.message}
      confirmLabel={confirming.confirmLabel}
      cancelLabel={confirming.cancelLabel}
      destructive={confirming.destructive}
      onconfirm={() => mounted.confirmAsk.current?.answer(true)}
      oncancel={() => mounted.confirmAsk.current?.answer(false)}
    />
  {/key}
{/if}
{#if mounted.pickAsk.current}
  {#key mounted.pickAsk.current.key}
    <PopupMenu
      id={pickMenuId}
      label={pickLabelOf(strings, mounted.pickAsk.current.options)}
      entries={pickEntries(mounted.pickAsk.current)}
      anchor={mounted.pickAsk.current.anchor}
      initialKey={selectedPickKey(mounted.pickAsk.current.options)}
      opener={mounted.pickAsk.current.anchor}
      resolver={shell.iconResolver}
      onclose={pickClosed}
    />
  {/key}
{/if}
