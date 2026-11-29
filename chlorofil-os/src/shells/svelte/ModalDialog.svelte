<script lang="ts">
  /**
   * A modal dialog (spec 05-shell §2.4 rule 3, decision 184), as the React shell's `Modal`: a
   * native `<dialog>` opened with `showModal()` while mounted, in the top layer over its backdrop,
   * the rest of the page inert. Escape is consumed on the dialog (the native cancel suppressed)
   * and dismisses it, so the shell's key controller does not also zoom out; Ctrl/Cmd chords stop
   * here (default kept). Tab and Shift+Tab wrap inside it; a press on the backdrop dismisses it.
   * Focus goes to `initialFocus` (a getter, read once the content has rendered), else the first
   * focusable element, and returns on destroy to the element that had it; it fades in and leaves
   * an exit copy (taken by its out transition while it is still open, which also closes it
   * without a dismiss). `placement` `top` is the quick switcher's.
   */
  import { onDestroy, onMount, type Snippet, tick } from "svelte";
  import { cn } from "@/lib/cn";
  import { activeFocusTarget, type FocusTarget } from "@/lib/dom";
  import { dialogPanel, dialogPlacement } from "@/shell-common/classes";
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
  const FOCUSABLE =
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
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
      const wanted = initialFocus?.();
      const first =
        (wanted?.isConnected ? wanted : null) ?? el.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? el).focus();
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

  const onKeydown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey) {
      event.stopPropagation();
      return;
    }
    if (event.key === "Escape") {
      if (event.defaultPrevented) return;
      event.preventDefault();
      ondismiss?.();
      return;
    }
    const el = dialog;
    if (event.key !== "Tab" || !el) return;
    const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !el.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !el.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  };
  const onClick = (event: MouseEvent) => {
    const el = dialog;
    if (!el || event.target !== el) return;
    const r = el.getBoundingClientRect();
    const inside =
      event.clientX >= r.left &&
      event.clientX <= r.right &&
      event.clientY >= r.top &&
      event.clientY <= r.bottom;
    if (!inside) ondismiss?.();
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
