/**
 * The "Watching" list of the Notifications settings (`data-section="watching"`), as the React
 * shell's `Watching`: each watched card by its title here (else `watchingCardGone`), marked "and
 * subtree" and "No access" (`data-watch`, `data-watch-subtree`, `data-watch-inaccessible`), with
 * Stop watching (`data-watch-stop`), after which focus goes to the list's heading.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show, untrack } from "solid-js";
import type { NotificationsApi } from "@/core/browser/services";
import { toastAction } from "@/shell-common/classes";
import { KeyedFor } from "./dom";
import { useControllerSnapshot, useControllerStart } from "@/bindings/solid";
import { createWatchingController } from "@/shell-common/notificationSettingsController";
import type { SolidShell } from "./shell";

export function WatchingList(props: { shell: SolidShell; api: NotificationsApi }): JSX.Element {
  const { strings } = props.shell.context.config;
  const watching = untrack(() => createWatchingController(props.shell.context, props.api));
  useControllerStart(watching);
  const rows = useControllerSnapshot(watching);
  let heading: HTMLHeadingElement | undefined;
  return (
    <section aria-label={strings.watchingHeading} data-section="watching">
      <h3
        ref={heading}
        tabindex="-1"
        class="text-sm font-semibold text-foreground focus:outline-none"
      >
        {strings.watchingHeading}
      </h3>
      <Show
        when={rows().length > 0}
        fallback={<p class="mt-2 text-sm text-muted-foreground">{strings.watchingEmpty}</p>}
      >
        <ul class="mt-2 flex flex-col gap-1">
          <KeyedFor each={rows()} by={(row) => row.id}>
            {(row) => (
              <li
                aria-label={row().title}
                data-watch={row().cardId}
                data-watch-subtree={row().subtree ? "" : undefined}
                data-watch-inaccessible={row().inaccessible ? "" : undefined}
                class="flex items-center gap-2 py-1"
              >
                <span class="min-w-0 flex-1 truncate text-sm text-foreground">
                  {row().title}
                  <Show when={row().subtree}>
                    <span class="ml-2 text-xs text-muted-foreground">
                      {strings.watchingSubtree}
                    </span>
                  </Show>
                  <Show when={row().inaccessible}>
                    <span class="ml-2 text-xs text-destructive">
                      {strings.watchingInaccessible}
                    </span>
                  </Show>
                </span>
                <button
                  type="button"
                  data-watch-stop=""
                  class={toastAction}
                  on:click={() => {
                    void watching.stopWatching(row().cardId).then(() => heading?.focus());
                  }}
                >
                  {strings.unwatch}
                </button>
              </li>
            )}
          </KeyedFor>
        </ul>
      </Show>
    </section>
  );
}
