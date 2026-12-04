/**
 * The storage banner and the page-hold indicator (spec 06-persistence-sync §1.1, 05-shell §1.5,
 * §10), `banners(shell)`, as the Solid shell's `Banners` and banners.ts: "Not saved"
 * (`role="alert"`, the backend's Problem title, Sign in after a 401) while the status is `error`,
 * else (`role="status"`) the failed cache write (decision 268) or the size warning while the
 * workspace is over 4MB; then, while the mount's page holds have any, the newest hold's reason (and
 * how many more) as a polite status strip (`data-page-hold`). Neither is dismissable. Under the
 * stage card's title bar in layout `cards`, in the top bar in `classic`.
 */
import { html, nothing, type TemplateResult } from "lit";
import { selectOversize, selectSyncStatus } from "@/core";
import { pageHoldBanner, saveFailureBanner, sizeWarningBanner } from "@/shell-common/classes";
import { pageHoldText } from "@/shell-common/pageHold";
import { storageBanner } from "@/shell-common/strings";
import type { LitShell } from "./shell";

/** Renders the storage status banner and the page hold banner. */
export function banners(shell: LitShell): TemplateResult | typeof nothing {
  const { store } = shell.context;
  const status = selectSyncStatus(store.getState());
  const oversize = selectOversize(store.getState());
  const { strings } = shell.context.config;
  const banner = storageBanner(strings, status, oversize);
  const held = pageHoldText(strings, shell.holds.get());
  if (!banner && !held) return nothing;
  const shown = !banner
    ? nothing
    : banner.kind !== "error"
      ? html`<div role="status" class=${sizeWarningBanner}>${banner.text}</div>`
      : html`<div role="alert" class=${saveFailureBanner}>
          ${banner.text}${banner.loginUrl
            ? html` <a href=${banner.loginUrl} class="underline underline-offset-2"
                >${strings.signIn}</a
              >`
            : nothing}
        </div>`;
  return html`${shown}${held
    ? html`<div role="status" data-page-hold="" class=${pageHoldBanner}>${held}</div>`
    : nothing}`;
}
