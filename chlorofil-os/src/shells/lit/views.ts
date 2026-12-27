/**
 * The Lit shell's lazy views (spec 03-views §1, 02-card-types §2.1), for `<chlorofil-lit-view>`
 * and `<chlorofil-lit-icon-view>`, as the Solid shell's `useLoadedView`: the module a `Lazy` view
 * names, loaded once per loader (`loadView`) and shared by every card of the type; while it loads
 * the value is "loading", a failed load is reported to `onViewError` as the card's view failure.
 */
import type { ReactiveControllerHost } from "lit";
import type { CardId, CardView, Lazy } from "@/core";
import { loadedView, loadView, type MountSize, reportViewError } from "@/shell-common/viewMount";
import type { LitShell } from "./shell";

/** A lazy view's module: the view, "loading", the load's error, or undefined without a view. */
export type LoadedView = CardView<never> | "loading" | Error | undefined;

/** The view a host shows for the `Lazy` it follows; the host updates when a load settles. */
export class LazyView {
  value: LoadedView = undefined;
  private readonly host: ReactiveControllerHost;
  private current: Lazy<CardView<never>> | undefined;
  private followed = false;

  constructor(host: ReactiveControllerHost) {
    this.host = host;
  }

  /** A failed load starts again with the host's next update (Reload card, rule 5). */
  retry(): void {
    if (!(this.value instanceof Error)) return;
    this.followed = false;
    this.host.requestUpdate();
  }

  /** Follows `lazy` (read in the host's `willUpdate`); a change starts its load. */
  follow<C>(
    lazy: Lazy<CardView<C>> | undefined,
    shell: LitShell,
    id: CardId,
    size: MountSize,
  ): void {
    const next = lazy as Lazy<CardView<never>> | undefined;
    if (this.followed && next === this.current) return;
    this.followed = true;
    this.current = next;
    if (next === undefined) {
      this.value = undefined;
      return;
    }
    const ready = loadedView(next);
    if (ready) {
      this.value = ready;
      return;
    }
    this.value = "loading";
    loadView(next).then(
      (view) => {
        if (this.current !== next) return;
        this.value = view;
        this.host.requestUpdate();
      },
      (error: unknown) => {
        if (this.current !== next) return;
        const failure = error instanceof Error ? error : new Error(String(error));
        this.value = failure;
        this.host.requestUpdate();
        reportViewError(
          { store: shell.context.store, onViewError: shell.views.onViewError },
          failure,
          id,
          size,
        );
      },
    );
  }
}
