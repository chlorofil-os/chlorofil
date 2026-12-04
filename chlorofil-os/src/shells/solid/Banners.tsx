/**
 * The storage banner and the page-hold indicator (spec 06-persistence-sync §1.1, 05-shell §1.5,
 * §10), as the React shell's `SaveFailureBanner` and `PageHoldBanner`: "Not saved" (`role="alert"`,
 * the backend's Problem title, Sign in after a 401) while the status is `error`, else
 * (`role="status"`) the failed cache write (decision 268) or the size warning while the workspace
 * is over 4MB; then, while the mount's page holds have any, the newest hold's reason (and how many
 * more) as a polite status strip (`data-page-hold`). Neither is dismissable. Under the stage card's
 * title bar in layout `cards`, in the top bar in `classic`.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import { pageHoldBanner, saveFailureBanner, sizeWarningBanner } from "@/shell-common/classes";
import { usePageHoldText, useStorageBanner } from "./banners";
import type { SolidShell } from "./shell";

export function Banners(props: { shell: SolidShell }): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const banner = useStorageBanner(shell);
  const held = usePageHoldText(shell);

  return (
    <>
      <Show when={banner()}>
        {(current) => (
          <Show
            when={current().kind !== "error"}
            fallback={
              <div role="alert" class={saveFailureBanner}>
                {current().text}
                <Show when={current().loginUrl}>
                  {(url) => (
                    <>
                      {" "}
                      <a href={url()} class="underline underline-offset-2">
                        {strings.signIn}
                      </a>
                    </>
                  )}
                </Show>
              </div>
            }
          >
            <div role="status" class={sizeWarningBanner}>
              {current().text}
            </div>
          </Show>
        )}
      </Show>
      <Show when={held()}>
        {(text) => (
          <div role="status" data-page-hold="" class={pageHoldBanner}>
            {text()}
          </div>
        )}
      </Show>
    </>
  );
}
