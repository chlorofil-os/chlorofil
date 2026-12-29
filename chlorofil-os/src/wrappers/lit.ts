/**
 * `<chlorofil-lit-workspace>` (spec 09-architecture §5.5): the Web Components shell as a Lit
 * element, defined by `defineChlorofilLitWorkspace()`. Its reactive properties are the inner
 * element's inputs in camelCase, the attribute ones also read from the same attributes; the changed
 * ones are put on the inner `<chlorofil-workspace>` before each update, so it starts once with the
 * first ones. The outbound events bubble out of it as they are; the inner element's `error` is
 * dispatched again on it. It adds no styles: the host sizes it and the inner element (e.g.
 * `block h-full [&>chlorofil-workspace]:block [&>chlorofil-workspace]:h-full`). The host registers
 * the card types (`registerBuiltInCardTypes` from `@chlorofil-os/elements`, its own) before it
 * connects, or passes them as `registry`.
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
    directory: { attribute: false },
    options: { attribute: false },
    iconResolver: { attribute: false },
    storagePrefix: { attribute: "storage-prefix" },
    routing: {},
    layout: {},
    layoutUserCanChange: { attribute: "layout-user-can-change", converter: userCanChange },
    workspaceId: { attribute: "workspace-id" },
    motionScale: { attribute: "motion-scale", type: Number },
  };

  declare registry: WorkspaceInputs["registry"];
  declare directory: WorkspaceInputs["directory"];
  declare options: WorkspaceInputs["options"];
  declare iconResolver: WorkspaceInputs["iconResolver"];
  declare storagePrefix: string | undefined;
  declare routing: WorkspaceRouting | undefined;
  declare layout: ShellLayout | undefined;
  declare layoutUserCanChange: boolean | undefined;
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

  /** Holds the page until it is released. */
  hold(reason: string): PageHold {
    return this.#workspace.hold(reason);
  }

  /** Light DOM: the inner element sits in the host's document styles, under the host's sizing. */
  protected override createRenderRoot(): HTMLElement {
    return this;
  }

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
