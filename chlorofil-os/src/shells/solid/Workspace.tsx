/**
 * The Solid shell on a booted workspace (spec 05-shell §1.2). The dock is right of the stage at ≥
 * 1024px, else over the stage card's body. The shell model is made once per boot; the shell tools
 * start last (and again on `capsVersion`, when the backend's capabilities arrive late), and the
 * body renders once they are registered, so no control paints disabled for a tool that is not there
 * yet. A layout switch waits a microtask, so the controllers process it before the new branch
 * mounts; one that leaves nothing focused (its `[⋯]` went with the old layout) focuses the new
 * layout's `[⋯]`.
 *
 * @jsxImportSource solid-js
 */
import { createSignal, type JSX, onCleanup, onMount, Show } from "solid-js";
import { selectShellLayout, watch as watchStore } from "@/core";
import { useControllerSelect, useControllerStart } from "@/bindings/solid";
import { nothingFocused } from "@/lib/dom";
import type { Boot } from "@/shell-common/boot";
import { cn } from "@/lib/cn";
import { shellRoot, shellStageRow } from "@/shell-common/classes";
import { dragStyleOf } from "@/shell-common/strings";
import { styleText } from "@/shell-common/styleText";
import { valueAccessor, watch } from "./reactive";
import { createSolidShell, type SolidShellOptions } from "./shell";
import { WORKSPACE_MENU_BUTTON_ATTR } from "@/shell-common/workspaceMenuEntries";
import { Banners } from "./Banners";
import { Breadcrumb } from "./Breadcrumb";
import { CardMenu } from "./CardMenu";
import { Dialogs } from "./Dialogs";
import { DockedCard } from "./DockedCard";
import { InboxButton } from "./InboxButton";
import { NavPanel } from "./NavPanel";
import { PanelToggle } from "./PanelToggle";
import { QuickSwitcher } from "./QuickSwitcher";
import { ReorderLine } from "./ReorderLine";
import { Stage } from "./Stage";
import { ToastStack } from "./ToastStack";
import { TopBar } from "./TopBar";
import { WorkspaceMenu } from "./WorkspaceMenu";

export function Workspace(props: { boot: Boot; options: SolidShellOptions }): JSX.Element {
  const shell = createSolidShell(props.boot, props.options);
  const { store, layout } = shell.context;
  const inbox = useControllerSelect(shell.inbox, (now) => now.model);
  const [shellLayout, setShellLayout] = createSignal(selectShellLayout(store.getState(), layout));
  onCleanup(
    watchStore(
      store,
      (state) => selectShellLayout(state, layout),
      (next) => {
        queueMicrotask(() => setShellLayout(() => next));
      },
    ),
  );
  const announcement = useControllerSelect(shell.announcer, (now) => now.text);
  const ready = useControllerSelect(shell.shellTools, (now) => now.ready);
  const menuRequest = useControllerSelect(shell.cardMenu, (now) => now.request);
  const dockOverlay = useControllerSelect(shell.dock, (now) => now.overlay);
  const dragStyle = styleText(dragStyleOf(props.options.chrome));
  const [root, setRoot] = createSignal<HTMLElement>();
  for (const controller of [
    shell.panel,
    shell.dock,
    ...(shell.bottomDock ? [shell.bottomDock] : []),
    shell.stage,
    shell.switcher,
    shell.cardMenu,
    shell.actions,
    shell.dialogs,
    shell.inbox,
    shell.toasts,
    shell.announcer,
    shell.drag,
    shell.tileResize,
    shell.keys,
  ]) {
    useControllerStart(controller);
  }
  useControllerStart(shell.shellTools, { restartOn: valueAccessor(shell.capsVersion) });
  onMount(() => {
    const el = root();
    if (el) onCleanup(shell.start(el));
  });
  watch(shellLayout, () => {
    if (!nothingFocused()) return;
    root()?.querySelector<HTMLElement>(`[${WORKSPACE_MENU_BUTTON_ATTR}]`)?.focus();
  });
  return (
    <div
      ref={setRoot}
      data-chlorofil-workspace=""
      data-shell-layout={shellLayout()}
      class={shellRoot[shellLayout()]}
      style={dragStyle}
    >
      <Show when={ready()}>
        <Show
          when={shellLayout() === "cards"}
          fallback={
            <>
              <TopBar shell={shell} />
              <div class="flex min-h-0 flex-1">
                <NavPanel shell={shell} belowTopBar />
                <div class={cn(shellStageRow.classic, shell.bottomDock && "min-h-0 flex-col")}>
                  <div class={shell.bottomDock ? "flex min-h-0 flex-1 gap-2" : "contents"}>
                    <Stage
                      shell={shell}
                      overlay={() => (
                        <Show when={dockOverlay()}>
                          <DockedCard shell={shell} overlay />
                        </Show>
                      )}
                    />
                    <Show when={!dockOverlay()}>
                      <DockedCard shell={shell} />
                    </Show>
                  </div>
                  <Show when={shell.bottomDock}>
                    {(controller) => <DockedCard shell={shell} controller={controller()} />}
                  </Show>
                </div>
              </div>
            </>
          }
        >
          <div class={shell.bottomDock ? "flex min-h-0 flex-1 flex-col gap-2" : "contents"}>
            <div class={shellStageRow.cards}>
              <NavPanel shell={shell} />
              <Stage
                shell={shell}
                leading={() => (
                  <>
                    <PanelToggle shell={shell} />
                    <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border" />
                    <Breadcrumb shell={shell} />
                    <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border" />
                  </>
                )}
                trailing={() => (
                  <>
                    <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border" />
                    <Show when={inbox()}>
                      {(model) => <InboxButton shell={shell} inbox={model()} />}
                    </Show>
                    <WorkspaceMenu shell={shell} />
                  </>
                )}
                banner={() => <Banners shell={shell} />}
                overlay={() => (
                  <Show when={dockOverlay()}>
                    <DockedCard shell={shell} overlay />
                  </Show>
                )}
              />
              <Show when={!dockOverlay()}>
                <DockedCard shell={shell} />
              </Show>
            </div>
            <Show when={shell.bottomDock}>
              {(controller) => <DockedCard shell={shell} controller={controller()} />}
            </Show>
          </div>
        </Show>
        <Show when={menuRequest()} keyed>
          {(request) => <CardMenu shell={shell} request={request} />}
        </Show>
        <QuickSwitcher shell={shell} />
        <ReorderLine shell={shell} />
      </Show>
      <Dialogs shell={shell} />
      <div aria-live="polite" class="sr-only">
        {announcement()}
      </div>
      <ToastStack shell={shell} />
    </div>
  );
}
