import { assistantFiles } from "@/shell-common/assistantFiles";
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { createValue, messageOf, type PageHolds } from "@/core";
import type { AssistantSource } from "@/core/assistant/provider";
import { createAppBridges } from "@/core/browser/appBridge";
import { WorkspaceContext } from "@/bindings/react";
import { Button } from "@/components/ui";
import type { Boot } from "@/shell-common/boot";
import type { MountOptions } from "@/shell-common/mountRuntime";
import { appHostWords, DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
import { markSaveFailed } from "@/shell-common/syncStatus";
import { workspaceAppInbox } from "@/shell-common/workspaces";
import { activityFeed } from "@/shell-common/activity";

/**
 * Boots the workspace and provides its instances: a blank frame until then, the error with Try
 * again if the boot fails (told to `onError`). `boot` must be stable; Try again runs it once more.
 */
export function WorkspaceProvider({
  boot: bootPage,
  options: { strings, sandboxOrigin, onError },
  assistant,
  holds,
  children,
}: {
  boot: () => Promise<Boot>;
  options: MountOptions;
  /** Where assistant cards get their model provider (spec 08-assistant §5). */
  assistant: AssistantSource;
  /** The mount's page holds (spec 05-shell §1.5). */
  holds: PageHolds;
  children: ReactNode;
}) {
  const [boot, setBoot] = useState<Boot | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [cancelConfirm] = useState(() => createValue<() => void>(() => undefined));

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
    const active = boot?.workspaces.storage;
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

  useEffect(() => (boot ? markSaveFailed(boot.store) : undefined), [boot]);

  const instances = useMemo(
    () =>
      boot && shown && activity
        ? {
            store: boot.store,
            workspaces: boot.workspaces,
            registry: boot.registry,
            persistence: boot.persistence,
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
              ...assistantFiles(boot, () => shown.workspace.services?.blobs),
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
