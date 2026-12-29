/**
 * The storage banner (a failed save, else a failed cache write or the size warning) and the
 * page-hold strip (spec 05-shell §1.5, §10). Neither is dismissable.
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
