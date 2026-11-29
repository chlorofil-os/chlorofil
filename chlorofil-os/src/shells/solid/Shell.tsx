/**
 * The Solid shell's root component (decision 241), what `mountChlorofilSolid` renders:
 * boots the workspace once (the mount runtime's `boot`), draws the blank desktop surface until it
 * resolves, then `Workspace`; when the boot fails, what went wrong and Try again (a new boot; a
 * failed one is not kept), and the failure goes to `onError` (spec 09-architecture §5).
 *
 * @jsxImportSource solid-js
 */
import { createSignal, type JSX, Match, Switch } from "solid-js";
import { messageOf } from "@/core";
import type { Boot } from "@/shell-common/boot";
import { cn } from "@/lib/cn";
import {
  bootFailureFrame,
  bootFailurePanel,
  buttonBase,
  buttonVariant,
  shellBooting,
} from "@/shell-common/classes";
import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
import type { SolidShellOptions } from "./shell";
import { Workspace } from "./Workspace";

export function Shell(props: {
  boot: () => Promise<Boot>;
  options: SolidShellOptions;
}): JSX.Element {
  const { boot, options } = props;
  const [booted, setBooted] = createSignal<Boot | null>(null);
  const [failure, setFailure] = createSignal<string | null>(null);
  const words = { ...DEFAULT_SHELL_STRINGS, ...options.strings };
  let attempt = 0;
  const run = () => {
    const mine = (attempt += 1);
    boot().then(
      (loaded) => {
        if (mine === attempt) setBooted(() => loaded);
      },
      (error: unknown) => {
        console.error("ChloroFilOS: the workspace could not be loaded.", error);
        if (mine !== attempt) return;
        setFailure(messageOf(error));
        try {
          options.onError?.(error, { phase: "boot" });
        } catch (hookError) {
          console.error(hookError);
        }
      },
    );
  };
  const retry = () => {
    setFailure(null);
    run();
  };
  run();
  return (
    <Switch fallback={<div class={shellBooting} />}>
      <Match when={failure()}>
        {(text) => (
          <div class={bootFailureFrame}>
            <div role="alert" class={bootFailurePanel}>
              <h1 class="text-base font-semibold">{words.bootFailed}</h1>
              <p class="mt-2 break-words text-sm text-muted-foreground">{text()}</p>
              <div class="mt-4 flex justify-end">
                <button
                  type="button"
                  class={cn(buttonBase, buttonVariant.primary)}
                  on:click={retry}
                >
                  {words.tryAgain}
                </button>
              </div>
            </div>
          </div>
        )}
      </Match>
      <Match when={booted()}>{(loaded) => <Workspace boot={loaded()} options={options} />}</Match>
    </Switch>
  );
}
