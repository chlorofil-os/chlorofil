import { useOversize, useSyncStatus } from "@/bindings/react";
import { saveFailureBanner, sizeWarningBanner } from "@/shell-common/classes";
import { storageBanner } from "@/shell-common/strings";
import { useShellModel } from "@/state/shellModel";

/**
 * The storage banner (spec 06-persistence-sync §1.1, 05-shell §10), one at a time and not
 * dismissable: "Not saved" as an alert, else the failed device cache write or the size warning as
 * a status (`storageBanner`).
 */
export function SaveFailureBanner() {
  const { strings } = useShellModel().actions.config;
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
