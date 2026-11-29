/**
 * `<ChlorofilWorkspace>` for Svelte 5 (decision 222; spec 09-architecture §5.5): the Web
 * Components shell (`<chlorofil-workspace>`, §5.2) as a Svelte component
 * (`ChlorofilWorkspace.svelte`, compiled by `@sveltejs/vite-plugin-svelte`). Its props are the
 * element's inputs in camelCase (wrappers/workspace.ts), `class`, and one lowercase callback prop
 * per event, Svelte 5's way (`onfocuschange`, `onthemechange`, `onsaveerror`, `onsyncstatus`,
 * `ontoolcalled`, `onworkspacechange`, `onerror`), each called with the event's `detail`. Through
 * `bind:this` it gives `element()` (the `<chlorofil-workspace>`, with its read-only `store` and
 * `commands`), `focusCard(id)` and `hold(reason)`. The host registers the card types
 * (`registerBuiltInCardTypes` from `@chlorofil-os/elements`, its own) before mounting it, or passes
 * them as `registry`. `tsc` sees a `.svelte` import as an untyped component, so this module gives
 * it its props' and exports' types.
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

/** One event's callback prop: called with its `detail`. */
type Callback<K extends keyof WorkspaceEventDetails> =
  | ((detail: WorkspaceEventDetails[K]) => void)
  | undefined;

/** The props of `<ChlorofilWorkspace>`. */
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
  /** The `<chlorofil-workspace>` element; undefined before mount. */
  element(): WorkspaceElement | undefined;
  /** `workspace.nav.focus` on card `id` (the element's `focusCard`). */
  focusCard(id: string): void;
  /** A page hold (spec 05-shell §1.5); undefined before mount. */
  hold(reason: string): PageHold | undefined;
}

export const ChlorofilWorkspace = Workspace as unknown as Component<
  ChlorofilWorkspaceProps,
  ChlorofilWorkspaceExports
>;
