/**
 * `<chlorofil-lit-workspace>` (decision 222; spec 09-architecture §5.5): the Web
 * Components shell (`<chlorofil-workspace>`, §5.2) as a Lit element, defined by
 * `defineChlorofilLitWorkspace()`. Its reactive properties are the element's inputs in camelCase
 * (wrappers/workspace.ts), the attribute ones also read from the same attributes
 * (`storage-key`, `routing`, `layout`, `layout-user-can-change`, `workspaces`, `workspace-id`,
 * `motion-scale`); before each update the changed ones are put on the inner element (a property
 * only when it changes identity), which it renders into its light DOM, so it starts once with the
 * first ones. The outbound events (spec 09-architecture §6) bubble out of it as they are; the
 * inner element's `error` is dispatched again on it. `element`, `store`, `commands`,
 * `focusCard(id)` and `hold(reason)` reach the inner element. It adds no styles: the host sizes
 * it and the inner element (e.g. `block h-full [&>chlorofil-workspace]:block
 * [&>chlorofil-workspace]:h-full`). The host registers the card types
 * (`registerBuiltInCardTypes` from `@chlorofil-os/elements`, its own) before it connects, or
 * passes them as `registry`.
 */
import { LitElement, type PropertyDeclarations, type PropertyValues } from "lit";
import type { CommandRegistry, PageHold, ShellLayout, WorkspaceStore } from "@/core";
import {
  type ChlorofilWorkspace as WorkspaceElement,
  defineChlorofilElements,
} from "@/elements/workspace";
import {
  createWorkspaceElement,
  setWorkspaceAttribute,
  setWorkspaceProperty,
  WORKSPACE_ATTRIBUTE_KEYS,
  WORKSPACE_PROPERTY_KEYS,
  type WorkspaceAttributeKey,
  type WorkspaceInputs,
  type WorkspacePropertyKey,
  type WorkspaceRouting,
} from "./workspace";

export type {
  WorkspaceErrorDetail,
  WorkspaceEventDetails,
  WorkspaceInputs,
  WorkspaceRouting,
} from "./workspace";

export const LIT_WORKSPACE_TAG = "chlorofil-lit-workspace";

/** `layout-user-can-change`: absent = unset, `"false"` = false, any other value = true. */
const userCanChange = {
  fromAttribute: (value: string | null): boolean | undefined =>
    value === null ? undefined : value !== "false",
};

const isPropertyKey = (key: PropertyKey): key is WorkspacePropertyKey =>
  (WORKSPACE_PROPERTY_KEYS as readonly PropertyKey[]).includes(key);

const isAttributeKey = (key: PropertyKey): key is WorkspaceAttributeKey =>
  (WORKSPACE_ATTRIBUTE_KEYS as readonly PropertyKey[]).includes(key);

export class ChlorofilLitWorkspace extends LitElement {
  static override properties: PropertyDeclarations = {
    registry: { attribute: false },
    storage: { attribute: false },
    directory: { attribute: false },
    options: { attribute: false },
    iconResolver: { attribute: false },
    storageKey: { attribute: "storage-key" },
    routing: {},
    layout: {},
    layoutUserCanChange: { attribute: "layout-user-can-change", converter: userCanChange },
    workspaces: { type: Boolean },
    workspaceId: { attribute: "workspace-id" },
    motionScale: { attribute: "motion-scale", type: Number },
  };

  declare registry: WorkspaceInputs["registry"];
  declare storage: WorkspaceInputs["storage"];
  declare directory: WorkspaceInputs["directory"];
  declare options: WorkspaceInputs["options"];
  declare iconResolver: WorkspaceInputs["iconResolver"];
  declare storageKey: string | undefined;
  declare routing: WorkspaceRouting | undefined;
  declare layout: ShellLayout | undefined;
  declare layoutUserCanChange: boolean | undefined;
  declare workspaces: boolean | undefined;
  declare workspaceId: string | undefined;
  declare motionScale: number | undefined;

  readonly #workspace: WorkspaceElement;

  constructor() {
    super();
    this.#workspace = createWorkspaceElement();
    this.#workspace.addEventListener("error", (event) => {
      const detail: unknown = event instanceof CustomEvent ? event.detail : undefined;
      this.dispatchEvent(new CustomEvent("error", { detail }));
    });
  }

  /** The inner `<chlorofil-workspace>`. */
  get element(): WorkspaceElement {
    return this.#workspace;
  }

  get store(): WorkspaceStore | undefined {
    return this.#workspace.store;
  }

  get commands(): CommandRegistry | undefined {
    return this.#workspace.commands;
  }

  /** `workspace.nav.focus` on card `id`. */
  focusCard(id: string): void {
    this.#workspace.focusCard(id);
  }

  /** A page hold (spec 05-shell §1.5) until it is released. */
  hold(reason: string): PageHold {
    return this.#workspace.hold(reason);
  }

  /** Light DOM: the inner element sits in the host's document styles, under the host's sizing. */
  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  /** The changed inputs onto the inner element, before it is rendered (first) or kept. */
  protected override willUpdate(changed: PropertyValues<this>): void {
    for (const key of changed.keys()) {
      if (isPropertyKey(key)) setWorkspaceProperty(this.#workspace, key, this[key]);
      else if (isAttributeKey(key)) setWorkspaceAttribute(this.#workspace, key, this[key]);
    }
  }

  protected override render(): WorkspaceElement {
    return this.#workspace;
  }
}

/** Defines `<chlorofil-lit-workspace>` and the Web Components shell's elements, once per page. */
export function defineChlorofilLitWorkspace(): void {
  defineChlorofilElements();
  if (!customElements.get(LIT_WORKSPACE_TAG))
    customElements.define(LIT_WORKSPACE_TAG, ChlorofilLitWorkspace);
}

declare global {
  interface HTMLElementTagNameMap {
    "chlorofil-lit-workspace": ChlorofilLitWorkspace;
  }
}
