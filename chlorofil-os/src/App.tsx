import type { PageHolds } from "./core";
import type { AssistantSource } from "./core/assistant/provider";
import type { AppHostOptions } from "./core/browser/appBridge";
import type { ShellOptions } from "./shell-common/strings";
import { Shell } from "./shell/Shell";
import type { Boot } from "./shell-common/boot";
import { WorkspaceProvider } from "./state/WorkspaceProvider";

/**
 * The React shell's root component: the workspace provider around the shell. `boot` (stable, from
 * `createBoot`) picks the storage, seed and types; the shell options (spec 09-architecture §5)
 * pick the layout, chrome, wording and tiles; `sandboxOrigin` the app frames' sandbox proxy (spec
 * 02-card-types §5.3); `assistant` where the assistant's model provider comes from (spec
 * 08-assistant §5); `holds` the mount's page holds (spec 05-shell §1.5). Mounted by
 * `mountChlorofil` (mount.tsx).
 */
export default function App({
  boot,
  layout,
  chrome,
  dock,
  strings,
  tiles,
  locale,
  sandboxOrigin,
  assistant,
  onError,
  holds,
}: ShellOptions &
  AppHostOptions & {
    boot: () => Promise<Boot>;
    assistant?: AssistantSource | undefined;
    holds?: PageHolds | undefined;
  }) {
  return (
    <WorkspaceProvider
      boot={boot}
      strings={strings}
      sandboxOrigin={sandboxOrigin}
      assistant={assistant}
      onError={onError}
      holds={holds}
    >
      <Shell
        {...(layout ? { layout } : {})}
        {...(chrome ? { chrome } : {})}
        {...(dock ? { dock } : {})}
        {...(strings ? { strings } : {})}
        {...(tiles ? { tiles } : {})}
        {...(locale ? { locale } : {})}
        {...(assistant ? { assistant } : {})}
      />
    </WorkspaceProvider>
  );
}
