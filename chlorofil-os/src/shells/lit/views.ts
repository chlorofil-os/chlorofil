/** The Lit shell's lazy views (shell-common/viewHost.ts `createLazyView`). */
import type { ReactiveControllerHost } from "lit";
import type { CardId, CardView, Lazy } from "@/core";
import { createLazyView, type LazyViewController, type LoadedView } from "@/shell-common/viewHost";
import type { MountSize } from "@/shell-common/viewMount";
import type { LitShell } from "./shell";

/** The view a host shows for the `Lazy` it follows; the host updates when a load settles. */
export class LazyView {
  private readonly host: ReactiveControllerHost;
  private view: LazyViewController<never> | undefined;
  private current: Lazy<CardView<never>> | undefined;
  private followed = false;

  constructor(host: ReactiveControllerHost) {
    this.host = host;
  }

  get value(): LoadedView<never> {
    return this.view?.snapshot();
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
    if (!this.view) {
      this.view = createLazyView<never>(shell);
      this.view.subscribe(() => this.host.requestUpdate());
    }
    this.view.follow(next, () => ({ id, size }));
  }
}
