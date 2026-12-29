/**
 * `<ChlorofilWorkspace>` for Svelte 5 (spec 09-architecture §5.5): the Web Components shell as a
 * Svelte component. Props: the element's inputs in camelCase, `class`, and one lowercase callback
 * per event (`onfocuschange`, `onerror`, …), called with the event's `detail`. The host registers
 * the card types (`registerBuiltInCardTypes` from `@chlorofil-os/elements`, its own) before
 * mounting it, or passes them as `registry`. `tsc` sees a `.svelte` import as an untyped component,
 * so this module gives it its props' and exports' types.
 */
import type { Component } from "svelte";
import type { PageHold } from "@/core";
import type { ChlorofilWorkspace as WorkspaceElement } from "@/elements/workspace";
import Workspace from "./ChlorofilWorkspace.svelte";
import type { WorkspaceEventDetails, WorkspaceInputs } from "./workspace";

export type {
  WorkspaceErrorDetail,
  WorkspaceEventDetails,
  WorkspaceInputs,
  WorkspaceRouting,
} from "./workspace";

type Callback<K extends keyof WorkspaceEventDetails> =
  | ((detail: WorkspaceEventDetails[K]) => void)
  | undefined;

export interface ChlorofilWorkspaceProps extends WorkspaceInputs {
  /** Classes on the `<chlorofil-workspace>` element (it needs a size, e.g. `block h-full`). */
  readonly class?: string | undefined;
  readonly onfocuschange?: Callback<"focusChange">;
  readonly onthemechange?: Callback<"themeChange">;
  readonly onsaveerror?: Callback<"saveError">;
  readonly onsyncstatus?: Callback<"syncStatus">;
  readonly ontoolcalled?: Callback<"toolCalled">;
  readonly onworkspacechange?: Callback<"workspaceChange">;
  readonly onerror?: Callback<"error">;
}

/** What a `bind:this` on `<ChlorofilWorkspace>` gives. */
export interface ChlorofilWorkspaceExports {
  /** Undefined before mount. */
  element(): WorkspaceElement | undefined;
  /** `workspace.nav.focus` on card `id`. */
  focusCard(id: string): void;
  /** A page hold; undefined before mount. */
  hold(reason: string): PageHold | undefined;
}

export const ChlorofilWorkspace = Workspace as unknown as Component<
  ChlorofilWorkspaceProps,
  ChlorofilWorkspaceExports
>;
