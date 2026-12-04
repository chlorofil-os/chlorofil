import { useOversize, useSyncStatus } from "@/bindings/react";
import { saveFailureBanner, sizeWarningBanner } from "@/shell-common/classes";
import { type ShellStrings, storageBanner } from "@/shell-common/strings";

/**
 * The storage banner (spec 06-persistence-sync §1.1, 05-shell §10), one at a time: "Not saved"
 * (`role="alert"`) persistent while the status is `error`, with the backend's Problem title when
 * there is one and a Sign in link after a 401 (spec 06-persistence-sync §8); otherwise
 * (`role="status"`) the failed device cache write while the status says so (decision 268), else the
 * persisted size warning while the serialised workspace is over 4MB, gone once a save measures it
 * under. Not dismissable. Placed under the stage card's title bar in layout `cards` and in the top
 * bar in `classic` (spec 05-shell §1.2). `<html data-save-failed>` is set by the workspace
 * provider, which owns the persistence loop.
 */
export function SaveFailureBanner({ strings }: { strings: ShellStrings }) {
  const banner = storageBanner(strings, useSyncStatus(), useOversize());
  if (!banner) return null;
  if (banner.kind !== "error") {
    return (
      <div role="status" className={sizeWarningBanner}>
        {banner.text}
      </div>
    );
  }
  return (
    <div role="alert" className={saveFailureBanner}>
      {banner.text}
      {banner.loginUrl ? (
        <>
          {" "}
          <a href={banner.loginUrl} className="underline underline-offset-2">
            {strings.signIn}
          </a>
        </>
      ) : null}
    </div>
  );
}
