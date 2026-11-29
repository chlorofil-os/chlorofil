/**
 * The dock (spec 05-shell §1.4, 10-shell-conformance §3.3), as the React shell's `DockedCard`:
 * the card in `ui.dockedCardId` (or `ui.bottomDockedCardId` when `controller` is the bottom dock)
 * in the standard full-size frame (`data-docked-card`, named by its H2): one title bar row (type
 * icon, number, the editable title, the card toolbar without stage navigation, Undock always last),
 * then its full view, a container's children as one column of thumbnails. Sized by the device's
 * `ui.dockWidth` or `ui.bottomDockHeight`, resized by the `separator` on its edge. `overlay`:
 * drawn over the stage card's body (the layout passes it there below 1024px), so the stage title
 * bar and the `classic` top bar stay uncovered. A right-click on the bar opens the card menu,
 * except on an edited title. Nothing renders while nothing is docked. Which card, how wide/tall,
 * the resize save and Undock are the dock controller's (dock.ts). Its body is a drop target (spec
 * 03-views §4, plan decision 94): a drop there appends to the docked card (the frame shows the
 * accent ring), on a docked trash it moves the card to the trash (the destructive ring and tint).
 * Its tiles and layout items move, appear and leave with the card motion (motion.ts), a change of
 * the docked card not being a move.
 *
 * @jsxImportSource solid-js
 */
import { createSignal, createUniqueId, type JSX, Show, untrack } from "solid-js";
import { DOCK_ATTR, DOCK_HEIGHT, DOCK_POSITION_ATTR, DOCK_TYPE, DOCK_WIDTH } from "@/core";
import { cn } from "@/lib/cn";
import {
  dangerRing,
  dockBody,
  dockFrame,
  dockPlacement,
  dockResizeHandle,
  dockResizeHandleTop,
  dockTabsBody,
  dockTitleBar,
  nestRing,
} from "@/shell-common/classes";
import type { DockController } from "@/shell-common/dockController";
import { showsCardId, showsCardIdLine, shownNumber } from "@/shell-common/strings";
import { useDock, useDockResize } from "./dock";
import { intoListeners, useDropMark } from "./drag";
import { Keyed } from "./dom";
import { useCardMotion } from "./motion";
import type { SolidShell } from "./shell";
import { contextMenuHandlers, type TitleRef, useCapabilities, useTitleBinding } from "./toolbar";
import { CardLayout } from "./CardLayout";
import { CardLeading } from "./CardLeading";
import { CardToolbar } from "./CardToolbar";
import { CardView } from "./CardView";
import { EditableText } from "./EditableText";
import { IconButton } from "./IconButton";
import { TrashDropOverlay } from "./TrashDropOverlay";

export function DockedCard(props: {
  shell: SolidShell;
  controller?: DockController | undefined;
  overlay?: boolean | undefined;
}): JSX.Element {
  const { shell } = props;
  const { config } = shell.context;
  const { strings } = config;
  const uid = createUniqueId();
  const headingId = `${uid}-heading`;
  const dockController = untrack(() => props.controller ?? shell.dock);
  const dock = useDock(shell, dockController);
  const [handle, setHandle] = createSignal<HTMLElement>();
  useDockResize(
    dockController,
    handle,
    untrack(() => dock.snapshot.position),
  );
  let title: TitleRef | undefined;
  const idOf = () => dock.node?.id ?? "";
  const dockedOf = () => dock.dockedId ?? "";
  useTitleBinding(shell, idOf, () => title);
  const tree = () => shell.context.store.getState().tree;
  const caps = useCapabilities(shell, () => dock.node ?? tree());
  const menuTriggers = contextMenuHandlers(shell, idOf);
  const mark = useDropMark(shell, () => dock.node?.id);
  const bodyDrop = () => (dock.node ? intoListeners(shell, dock.node.id, "dock") : {});
  const rename = (value: string) => {
    if (dock.node) shell.actions.rename(dock.node.id, value);
  };
  const [frame, setFrame] = createSignal<HTMLElement>();
  useCardMotion(frame, dockedOf);

  return (
    <Show when={dock.node}>
      {(node) => {
        const range = () => (dock.below ? DOCK_HEIGHT : DOCK_WIDTH);
        return (
          <aside
            ref={setFrame}
            aria-labelledby={headingId}
            {...{
              [DOCK_ATTR]: dockedOf(),
              [DOCK_POSITION_ATTR]: dock.snapshot.position,
            }}
            class={cn(
              dockFrame,
              dock.below
                ? dockPlacement.below
                : props.overlay
                  ? dockPlacement.overlay
                  : dockPlacement.beside,
              mark() === "nest" && nestRing,
              mark() === "trash" && dangerRing,
            )}
            style={dock.below ? { height: dock.height } : { width: dock.width }}
          >
            <div
              ref={setHandle}
              role="separator"
              aria-orientation={dock.below ? "horizontal" : "vertical"}
              aria-label={strings.resizeDock}
              aria-valuenow={dock.below ? dock.snapshot.height : dock.snapshot.width}
              aria-valuemin={range().min}
              aria-valuemax={range().max}
              tabindex={0}
              data-dock-resize=""
              class={dock.below ? dockResizeHandleTop : dockResizeHandle}
            />
            <header class={dockTitleBar} on:contextmenu={menuTriggers["on:contextmenu"]}>
              <Keyed key={node().id}>
                {() => (
                  <CardLeading
                    shell={shell}
                    node={node()}
                    number={shownNumber(config, node(), dock.number)}
                    uid={showsCardId(config, node()) ? node().id : undefined}
                  />
                )}
              </Keyed>
              <div data-title-column="" class="min-w-0 flex-1">
                <h2 id={headingId} tabindex={-1} class="min-w-0 focus:outline-none">
                  <Keyed key={node().id}>
                    {() => (
                      <EditableText
                        ref={(given) => {
                          title = given;
                        }}
                        value={node().title}
                        editable={caps().canRename}
                        label={strings.titleLabel}
                        hint={strings.clickToRename}
                        textClass="text-lg font-semibold"
                        onChange={rename}
                      />
                    )}
                  </Keyed>
                </h2>
                <Show when={showsCardIdLine(config, node())}>
                  <div class="flex min-w-0 items-center gap-1">
                    <span
                      data-card-uuid=""
                      title={node().id}
                      class="min-w-0 truncate font-mono text-[11px] leading-4 text-muted-foreground"
                    >
                      {node().id}
                    </span>
                  </div>
                </Show>
              </div>
              <Keyed key={node().id}>
                {() => <CardToolbar shell={shell} node={node()} size="dock" />}
              </Keyed>
              <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border" />
              <IconButton
                icon={dock.below ? "panel-bottom-close" : "panel-right-close"}
                label={strings.undock}
                buttonClass="shrink-0"
                resolver={shell.iconResolver}
                onPress={() => {
                  dockController.undock();
                }}
              />
            </header>
            <div class="relative flex min-h-0 flex-1 flex-col">
              <Show when={mark() === "trash"}>
                <TrashDropOverlay label={strings.dropToTrash} />
              </Show>
              <div {...bodyDrop()} class={node().type === DOCK_TYPE ? dockTabsBody : dockBody}>
                <Keyed key={node().id}>
                  {() => (
                    <CardView
                      shell={shell}
                      node={node()}
                      size="full"
                      layout={(spec) => (
                        <CardLayout shell={shell} ownerId={node().id} spec={spec} docked />
                      )}
                    />
                  )}
                </Keyed>
              </div>
            </div>
          </aside>
        );
      }}
    </Show>
  );
}
