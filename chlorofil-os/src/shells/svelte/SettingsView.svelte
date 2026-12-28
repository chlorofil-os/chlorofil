<script lang="ts">
  /**
   * A type's `views.settings` in the Settings dialog (spec 05-shell §4.4), as the React shell's
   * `CardViewHost` at size `settings`: the view loaded (views.svelte.ts `useLoadedView`) and
   * mounted with a full context in a `data-chlorofil-card` box (`useMountedView`); a view that
   * fails shows its message.
   */
  import { type CardId, type CardView, type FullContext, type Lazy, messageOf } from "@/core";
  import { portal } from "./dom";
  import type { SvelteShell } from "./shell";
  import { useLoadedView, useMountedView } from "./views.svelte";
  import FieldsForm from "./FieldsForm.svelte";

  let {
    shell,
    cardId,
    view,
  }: { shell: SvelteShell; cardId: CardId; view: Lazy<CardView<FullContext>> } = $props();
  const loaded = useLoadedView(
    shell,
    () => view,
    () => ({ id: cardId, size: "full" }),
  );
  let thrown: { readonly error: unknown } | null = $state.raw(null);
  const failure = $derived(
    thrown ? thrown : loaded.current instanceof Error ? { error: loaded.current } : null,
  );
  let box: HTMLElement | undefined = $state();
  const mounted = useMountedView({
    shell,
    box: () => box,
    id: () => cardId,
    size: "full",
    view: () => {
      const now = loaded.current;
      return now && now !== "loading" && !(now instanceof Error) ? now : undefined;
    },
    onError: (error: unknown) => {
      thrown = { error };
    },
  });
</script>

<div data-chlorofil-card={cardId} class="mt-4 flex flex-col">
  {#if failure}
    <p role="alert" class="text-sm text-destructive">{messageOf(failure.error)}</p>
  {:else}
    <div bind:this={box} class="flex flex-col"></div>
  {/if}
  {#each mounted.forms.current as entry (entry.key)}
    <div class="contents">
      <div class="contents" {@attach portal(entry.el)}><FieldsForm {shell} {cardId} /></div>
    </div>
  {/each}
</div>
