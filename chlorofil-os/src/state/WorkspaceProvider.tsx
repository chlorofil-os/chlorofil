import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import { messageOf, type PageHolds } from "@/core";
import type { AssistantSource } from "@/core/assistant/provider";
import { WorkspaceContext, type WorkspaceInstances } from "@/bindings/react";
import { Button } from "@/components/ui";
import type { Boot } from "@/shell-common/boot";
import { bootFailureFrame, bootFailurePanel, shellBooting } from "@/shell-common/classes";
import type { MountOptions } from "@/shell-common/mountRuntime";
import { documentPage } from "@/shell-common/documentPage";
import { createShellModel, type ShellModel, type ShellPage } from "@/shell-common/shellModel";
import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";

const NOT_BOOTED = () => () => undefined;

/**
 * The React shell's page: its own zooms and a hash change render synchronously, a caller's change is
 * given one task to render. The hash sync's `reveal` is not the stage controller's: StrictMode's
 * second effect run stops that one, and a reveal it started at load with it.
 */
function reactPage(): ShellPage {
  const page = documentPage({
    apply: (change, { own }) => {
      if (own) {
        flushSync(() => void change());
        return undefined;
      }
      return (async () => {
        await change();
        await new Promise((resolve) => setTimeout(resolve, 0));
      })();
    },
    show: (focus) => {
      flushSync(focus);
      return Promise.resolve();
    },
  });
  return { ...page, reveal: (id) => void page.stage.reveal?.(id) };
}

/**
 * Boots the workspace, makes the shell's model and provides its instances: a blank frame until
 * then, the error with Try again if the boot fails (told to `onError`). `boot` and `options` must
 * be stable; Try again runs the boot once more.
 */
export function WorkspaceProvider({
  boot: bootPage,
  options,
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
  children: (shell: ShellModel) => ReactNode;
}) {
  const { strings, onError } = options;
  const [boot, setBoot] = useState<Boot | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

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

  const shell = useMemo(
    () => boot && createShellModel(boot, { ...options, assistant, holds }, reactPage()),
    [boot, options, assistant, holds],
  );
  const storage = boot?.workspaces.storage;
  const shown = useSyncExternalStore(
    storage?.subscribe ?? NOT_BOOTED,
    () => storage?.get().workspace,
  );
  /** `apps` is a new function per workspace, so a card's view mounts again on a switch. */
  const instances = useMemo<WorkspaceInstances | null>(
    () =>
      boot && shell && shown
        ? {
            store: boot.store,
            workspaces: boot.workspaces,
            registry: boot.registry,
            persistence: boot.persistence,
            purgedAtBoot: boot.purged,
            apps: (id, signal) => shell.views.app(id, signal),
            share: shown.share ?? null,
            services: shown.services ?? null,
            assistant: shell.views.assistant,
            activity: shell.views.activity,
            holds,
            onError,
          }
        : null,
    [boot, shell, shown, holds, onError],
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
  if (!shell || !instances) return <div className={shellBooting} />;

  return <WorkspaceContext.Provider value={instances}>{children(shell)}</WorkspaceContext.Provider>;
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
    <div className={bootFailureFrame}>
      <div role="alert" className={bootFailurePanel}>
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
