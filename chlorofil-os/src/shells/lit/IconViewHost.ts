/**
 * A type's own icon view (spec 02-card-types §2.1 `views.icon`, §1.1), `<chlorofil-lit-icon-view>`,
 * as the Solid shell's `IconViewHost`: the shared mount loop (`mountCardView`) into a container
 * `data-size="icon"` with the classes of the shell's default icon (`boxClass`). The `fallback`,
 * the shell's default icon, shows instead when the type has no icon view, while a lazy one loads,
 * and in place of one that fails: the cell has no room for the render-failure message (rule 5);
 * the failure still reaches `onViewError`.
 */
import { html, type PropertyDeclarations, type TemplateResult } from "lit";
import { ref } from "lit/directives/ref.js";
import type { CardNode, CardView, Disposable, IconContext } from "@/core";
import { iconViewOf, mountCardView } from "@/shell-common/viewMount";
import { ShellElement } from "./element";
import { CardTypesRevision } from "./reactive";
import type { LitShell } from "./shell";
import { LazyView } from "./views";

const NO_CHILDREN: Disposable = { unmount: () => undefined };

export class LitIconViewHost extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    node: { attribute: false },
    boxClass: { attribute: false },
    fallback: { attribute: false },
    failed: { state: true },
  };

  declare shell: LitShell;
  declare node: CardNode;
  declare boxClass: string;
  declare fallback: TemplateResult | undefined;
  declare failed: boolean;
  private readonly lazy = new LazyView(this);
  private box: HTMLElement | undefined;
  private mounted: { box: HTMLElement; id: string; view: object; stop: () => void } | undefined;

  constructor() {
    super();
    this.failed = false;
    new CardTypesRevision(this);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.mounted?.stop();
      this.mounted = undefined;
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated && !this.mounted) this.requestUpdate();
  }

  private readonly setBox = (el: Element | undefined) => {
    this.box = el instanceof HTMLElement ? el : undefined;
  };

  private shownView(): CardView<IconContext> | undefined {
    const now = this.lazy.value;
    return now && now !== "loading" && !(now instanceof Error) ? now : undefined;
  }

  protected override willUpdate(): void {
    this.lazy.follow(iconViewOf(this.node), this.shell, this.node.id, "icon");
  }

  protected override updated(): void {
    const view = this.failed ? undefined : this.shownView();
    const box = this.box;
    const id = this.node.id;
    const current = this.mounted;
    if (current && current.box === box && current.id === id && current.view === view) return;
    current?.stop();
    this.mounted = undefined;
    if (!box || !view) return;
    const { store, registry } = this.shell.context;
    const stop = mountCardView({
      host: {
        store,
        registry,
        dev: import.meta.env.DEV,
        ...(this.shell.views.onViewError ? { onViewError: this.shell.views.onViewError } : {}),
        mountLayout: () => NO_CHILDREN,
        mountChildIcons: () => NO_CHILDREN,
      },
      id,
      size: "icon",
      view,
      box,
      className: this.boxClass,
      onError: () => {
        this.failed = true;
      },
    });
    this.mounted = { box, id, view, stop };
  }

  protected override render(): unknown {
    if (this.shownView() && !this.failed) {
      return html`<span ${ref(this.setBox)} class="contents"></span>`;
    }
    return this.fallback;
  }
}
