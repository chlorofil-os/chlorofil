import { html, nothing, type TemplateResult } from "lit";
import { selectOversize, selectSyncStatus } from "@/core";
import { pageHoldBanner, saveFailureBanner, sizeWarningBanner } from "@/shell-common/classes";
import { pageHoldText } from "@/shell-common/pageHold";
import { storageBanner } from "@/shell-common/strings";
import type { LitShell } from "./shell";

/**
 * The storage banner (a failed save, else a failed cache write or the size warning) and the
 * page-hold strip (spec 05-shell §1.5, §10). Neither is dismissable.
 */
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
