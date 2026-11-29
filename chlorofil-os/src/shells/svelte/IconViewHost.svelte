<script lang="ts">
  /**
   * A type's own icon view (spec 02-card-types §2.1 `views.icon`, §1.1), as the React shell's
   * `IconViewHost`: the shared mount loop (shell-common/viewMount.ts `mountCardView`) into a
   * container `data-size="icon"` with the classes of the shell's default icon (`boxClass`). The
   * `children`, the shell's default icon, show instead when the type has no icon view, while a
   * lazy one loads, and in place of one that fails: the cell has no room for the render-failure
   * message (rule 5); the failure still reaches `onViewError`. The view mounts again only for
   * another card id or view, not for each new node of the same card.
   */
  import { type Snippet, untrack } from "svelte";
  import type { CardNode, Disposable } from "@/core";
  import { iconViewOf, mountCardView } from "@/shell-common/viewMount";
  import type { SvelteShell } from "./shell";
  import { useLoadedView } from "./views.svelte";

  let {
    shell,
    node,
    boxClass,
    children,
  }: { shell: SvelteShell; node: CardNode; boxClass: string; children?: Snippet } = $props();
  const NO_CHILDREN: Disposable = { unmount: () => undefined };
  const loaded = useLoadedView(
    shell,
    () => iconViewOf(node),
    () => ({ id: node.id, size: "icon" }),
  );
  let failed = $state(false);
  let box: HTMLElement | undefined = $state();
  const view = $derived.by(() => {
    const now = loaded.current;
    return now && now !== "loading" && !(now instanceof Error) ? now : undefined;
  });

  const shownId = $derived(node.id);
  $effect(() => {
    const el = box;
    const id = shownId;
    const shown = view;
    if (!el || !shown) return;
    return untrack(() => {
      const { store, registry } = shell.context;
      return mountCardView({
        host: {
          store,
          registry,
          dev: import.meta.env.DEV,
          ...(shell.views.onViewError ? { onViewError: shell.views.onViewError } : {}),
          mountLayout: () => NO_CHILDREN,
          mountChildIcons: () => NO_CHILDREN,
        },
        id,
        size: "icon",
        view: shown,
        box: el,
        className: boxClass,
        onError: () => {
          failed = true;
        },
      });
    });
  });
</script>

{#if view && !failed}
  <span bind:this={box} class="contents"></span>
{:else}
  {@render children?.()}
{/if}
