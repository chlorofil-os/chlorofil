import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { createPageHolds, createValue, type ErrorInfo, messageOf, type PageHolds } from "@/core";
import type { AssistantSource } from "@/core/assistant/provider";
import { createAppBridges } from "@/core/browser/appBridge";
import { createPersistence, type Persistence } from "@/core/browser/storage";
import { WorkspaceContext } from "@/bindings/react";
import { Button } from "@/components/ui";
import { appHostWords, DEFAULT_SHELL_STRINGS, type ShellStrings } from "@/shell-common/strings";
import type { Boot } from "@/shell-common/boot";
import { markSaveFailed } from "@/shell-common/syncStatus";
import { workspaceAppInbox } from "@/shell-common/workspaces";
import { activityFeed } from "@/shell-common/activity";

/** No `assistant` mount option: assistant cards offer the dev stub only, else are unavailable. */
const NO_ASSISTANT: AssistantSource = { options: undefined };

/**
 * Loads the workspace through the storage adapter, creates the store and the command registry
 * once (`boot`, shell-common/boot.ts `createBoot`), then runs the persistence loop for the
 * workspace and the audit log (spec 06-persistence-sync §1.1, 09-architecture §4, 07-commands §7),
 * and the `ctx.app` factory of iframe cards (spec 02-card-types §5). Renders a blank frame until
 * `load()` resolves, and the error with Try again if the boot fails (an unregistered root type, a
 * seed that throws). `boot` must be stable for the life of the mount; Try again bumps `attempt`,
 * which re-runs the boot effect (a failed boot is not kept). Storage that cannot be read runs the
 * initial workspace with the save-failure banner (spec 06-persistence-sync §1.1). A failed boot and
 * every view failure go to `onError` (spec 09-architecture §5). The boot's trash purge count goes
 * to the shell with the instances, for its announcement (spec 05-shell §4.6). Assistant cards get
 * their channel (spec 08-assistant §1) from `assistant`, the boot's assistant scope and a
 * `cancelConfirm` the shell fills in; app cards forward `ui/message` / `ui/update-model-context` to
 * them through one inbox (one per workspace) (spec 02-card-types §5.2), none with `assistant:
 * false`. Activity cards get the feed of recent changes (`activityFeed`, decision 187). With more
 * than one workspace the boot runs the persistence loops, and `share` and `services` are the active
 * workspace's, following a switch.
 */
export function WorkspaceProvider({
  boot: bootPage,
  strings,
  sandboxOrigin,
  assistant = NO_ASSISTANT,
  onError,
  children,
  holds: holdsProp,
}: {
  /** Told of every view failure and of a failed boot (spec 09-architecture §5 `onError`). */
  onError?: ((error: unknown, info: ErrorInfo) => void) | undefined;
  boot: () => Promise<Boot>;
  /** Where assistant cards get their model provider (spec 08-assistant §5). */
  assistant?: AssistantSource | undefined;
  /**
   * The app frames' sandbox proxy origin (spec 02-card-types §5.3); unset = opaque-origin frames.
   */
  sandboxOrigin?: string | undefined;
  /**
   * The shell's wording (spec 09-architecture §5 `strings`): the boot failure's title and retry,
   * app hosts.
   */
  strings?: Partial<ShellStrings> | undefined;
  children: ReactNode;
  /** The mount's page holds (spec 05-shell §1.5); absent = the provider's own. */
  holds?: PageHolds | undefined;
}) {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [persistence, setPersistence] = useState<Persistence | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [cancelConfirm] = useState(() => createValue<() => void>(() => undefined));
  const [ownHolds] = useState(createPageHolds);
  const holds = holdsProp ?? ownHolds;

  const retry = useCallback(() => {
    setFailure(null);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    bootPage().then(
      (loaded) => {
        if (!cancelled) setBoot(loaded);
      },
      (error: unknown) => {
        console.error("ChloroFilOS: the workspace could not be loaded.", error);
        if (cancelled) return;
        setFailure(messageOf(error));
        try {
          onError?.(error, { phase: "boot" });
        } catch (hookError) {
          console.error(hookError);
        }
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the hook as it was when the boot ran
  }, [bootPage, attempt]);

  const [storage, setStorage] = useState<Boot["storage"] | null>(null);
  useEffect(() => {
    const active = boot?.workspaces?.storage;
    if (!active) return;
    setStorage(active.get());
    return active.subscribe(setStorage);
  }, [boot]);
  const shown = storage ?? boot?.storage;
  const inbox = useMemo(() => workspaceAppInbox(boot?.workspaces), [boot]);
  const gone = strings?.activityCardGone ?? DEFAULT_SHELL_STRINGS.activityCardGone;
  const services = shown?.workspace.services;
  const activity = useMemo(
    () => boot && activityFeed(boot.registry, boot.store, () => services, gone),
    [boot, services, gone],
  );

  useEffect(() => {
    if (!boot) return;
    const loop =
      boot.persistence ??
      createPersistence(boot.store, boot.storage.workspace, {
        unavailable: boot.unavailable,
        audit: { log: boot.audit, storage: boot.storage.audit },
      });
    setPersistence(loop);
    const offSaveFailed = markSaveFailed(boot.store);
    return () => {
      offSaveFailed();
      loop.dispose();
    };
  }, [boot]);

  const instances = useMemo(
    () =>
      boot && persistence && shown && activity
        ? {
            store: boot.store,
            ...(boot.workspaces ? { workspaces: boot.workspaces } : {}),
            registry: boot.registry,
            persistence,
            purgedAtBoot: boot.purged,
            apps: createAppBridges(boot.registry, boot.store, {
              sandboxOrigin,
              words: appHostWords({ ...DEFAULT_SHELL_STRINGS, ...strings }),
              inbox: assistant.options === false ? undefined : inbox,
            }),
            share: shown.workspace.share ?? null,
            services: shown.workspace.services ?? null,
            assistant: {
              registry: boot.registry,
              store: boot.store,
              source: assistant,
              scope: boot.assistantScope,
              cancelConfirm,
              apps: inbox,
            },
            activity,
            holds,
            onError,
          }
        : null,
    [
      boot,
      persistence,
      shown,
      sandboxOrigin,
      strings,
      assistant,
      cancelConfirm,
      inbox,
      activity,
      onError,
      holds,
    ],
  );

  if (failure !== null) {
    return (
      <BootFailure
        title={strings?.bootFailed ?? DEFAULT_SHELL_STRINGS.bootFailed}
        retryLabel={strings?.tryAgain ?? DEFAULT_SHELL_STRINGS.tryAgain}
        message={failure}
        onRetry={retry}
      />
    );
  }
  if (!instances) return <div className="h-full bg-chlorofil-desktop" />;

  return <WorkspaceContext.Provider value={instances}>{children}</WorkspaceContext.Provider>;
}

/** The boot failed: what went wrong, and a way to boot again. */
function BootFailure({
  title,
  retryLabel,
  message,
  onRetry,
}: {
  title: string;
  retryLabel: string;
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex h-full items-center justify-center bg-chlorofil-desktop p-4">
      <div
        role="alert"
        className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground shadow-sm"
      >
        <h1 className="text-base font-semibold">{title}</h1>
        <p className="mt-2 break-words text-sm text-muted-foreground">{message}</p>
        <div className="mt-4 flex justify-end">
          <Button variant="primary" onClick={onRetry}>
            {retryLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
