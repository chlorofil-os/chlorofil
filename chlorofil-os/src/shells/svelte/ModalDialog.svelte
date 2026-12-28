<script lang="ts">
  /**
   * A modal dialog (spec 05-shell §2.4 rule 3): a native `<dialog>` opened with `showModal()` while
   * mounted. Escape and a press on the backdrop ask to dismiss it. Focus goes to `initialFocus` (a
   * getter, read once the content has rendered), else the first focusable element, and returns on
   * destroy to the element that had it. Its out transition takes the exit copy while it is still
   * open and closes it without a dismiss. `placement` `top` is the quick switcher's.
   */
  import { onDestroy, onMount, type Snippet, tick } from "svelte";
  import { cn } from "@/lib/cn";
  import { activeFocusTarget, type FocusTarget } from "@/lib/dom";
  import { dialogPanel, dialogPlacement } from "@/shell-common/classes";
  import { focusInitial, modalKeydown, onBackdrop } from "@/shell-common/modalKeys";
  import { finishExits } from "@/shell-common/overlays";
  import { overlayExit, playExit } from "./menu.svelte";

  let {
    label,
    labelledBy,
    describedBy,
    placement = "center",
    initialFocus,
    panelClass,
    ondismiss,
    children,
  }: {
    label?: string | undefined;
    labelledBy?: string | undefined;
    describedBy?: string | undefined;
    placement?: keyof typeof dialogPlacement;
    initialFocus?: (() => HTMLElement | null | undefined) | undefined;
    panelClass?: string | undefined;
    ondismiss?: () => void;
    children?: Snippet;
  } = $props();
  let dialog: HTMLDialogElement | undefined = $state();
  let restoreTo: FocusTarget | null = null;
  let leaving = false;
  let shown: HTMLDialogElement | undefined;
  const cancel = (event: Event) => event.preventDefault();
  const closed = () => {
    if (!leaving && dialog && !dialog.open) ondismiss?.();
  };
  const leave = (node: HTMLElement) => {
    leaving = true;
    return overlayExit(node);
  };

  onMount(() => {
    const el = dialog;
    if (!el) return;
    shown = el;
    restoreTo = activeFocusTarget();
    el.addEventListener("cancel", cancel);
    finishExits();
    if (!el.open) el.showModal();
    el.addEventListener("close", closed);
    void tick().then(() => {
      if (leaving) return;
      focusInitial(el, initialFocus?.());
    });
  });
  onDestroy(() => {
    const el = shown;
    if (!el) return;
    leaving = true;
    el.removeEventListener("cancel", cancel);
    el.removeEventListener("close", closed);
    if (el.open) el.close();
    playExit(el);
    if (restoreTo?.isConnected) restoreTo.focus();
  });

  const dismiss = () => ondismiss?.();
  const onKeydown = (event: KeyboardEvent) => modalKeydown(dialog, event, dismiss);
  const onClick = (event: MouseEvent) => {
    if (onBackdrop(dialog, event)) dismiss();
  };
</script>

<dialog
  bind:this={dialog}
  role="dialog"
  aria-modal="true"
  aria-labelledby={labelledBy}
  aria-label={label}
  aria-describedby={describedBy}
  class={cn(dialogPanel, dialogPlacement[placement], panelClass)}
  onkeydown={onKeydown}
  onclick={onClick}
  out:leave|global
>
  {@render children?.()}
</dialog>
