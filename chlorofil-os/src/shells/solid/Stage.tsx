/**
 * The stage (spec 05-shell §1.1): the focused card in the full-size frame, a `<main>` named by its
 * H1. The render functions `leading` and `trailing` take the layout's parts of the title bar,
 * `banner` what sits under it, `overlay` what is drawn over the body. A right-click on the bar
 * opens the card menu, except on an edited title. The body is a fresh element per focused card, so
 * its zoom animation runs once per zoom. It is a drop target: a card dropped outside any tile goes
 * last into the focused card, or on the trash's body to the trash. Its tiles and layout items move
 * with the card motion, a zoom not being a move.
 *
 * @jsxImportSource solid-js
 */
import { createSignal, type JSX, Show } from "solid-js";
import { cn } from "@/lib/cn";
import { stageBar, stageBody, stageFrame, trashRing } from "@/shell-common/classes";
import { showsCardId, showsCardIdLine, shownNumber } from "@/shell-common/strings";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { intoListeners, useDropMark } from "./drag";
import { Keyed } from "./dom";
import { useCardMotion } from "./motion";
import { STAGE_HEADING_ID } from "@/shell-common/stageHeading";
import type { SolidShell } from "./shell";
import { useStage } from "./stage";
import { contextMenuHandlers, type TitleRef, useTitleEditable, useTitleBinding } from "./toolbar";
import { CardLayout } from "./CardLayout";
import { CardLeading } from "./CardLeading";
import { CardToolbar } from "./CardToolbar";
import { CardView } from "./CardView";
import { EditableText } from "./EditableText";
import { TrashDropOverlay } from "./TrashDropOverlay";

export function Stage(props: {
  shell: SolidShell;
  frameClass?: string | undefined;
  leading?: (() => JSX.Element) | undefined;
  trailing?: (() => JSX.Element) | undefined;
  banner?: (() => JSX.Element) | undefined;
  overlay?: (() => JSX.Element) | undefined;
}): JSX.Element {
  const { shell } = props;
  const { config } = shell.context;
  const [main, setMain] = createSignal<HTMLElement>();
  const [body, setBody] = createSignal<HTMLElement>();
  const stage = useStage(shell, main, body);
  const node = () => stage.node;
  const barAttrs = { [ZOOM_SWAP_ATTR]: "stage-bar" };
  const rename = (value: string) => {
    shell.actions.rename(node().id, value);
  };
  let title: TitleRef | undefined;
  useTitleBinding(
    shell,
    () => node().id,
    () => title,
  );
  const titleEditable = useTitleEditable(shell, node);
  const menuTriggers = contextMenuHandlers(shell, () => node().id);
  const mark = useDropMark(shell, () => node().id);
  const bodyDrop = () => intoListeners(shell, node().id, "stage");
  useCardMotion(main);
  return (
    <main
      ref={setMain}
      aria-labelledby={STAGE_HEADING_ID}
      data-chlorofil-card={node().id}
      class={cn(stageFrame, props.frameClass)}
    >
      <header {...barAttrs} on:contextmenu={menuTriggers["on:contextmenu"]} class={stageBar(false)}>
        <Show when={props.leading}>
          {(leading) => (
            <div class="flex min-w-0 max-w-max flex-[1_1_24rem] items-center gap-3">
              {leading()()}
            </div>
          )}
        </Show>
        <Keyed key={node().id}>
          {() => (
            <CardLeading
              shell={shell}
              node={node()}
              number={shownNumber(config, node(), stage.number)}
              uid={showsCardId(config, node()) ? node().id : undefined}
            />
          )}
        </Keyed>
        <div data-title-column="" class="min-w-32 flex-[1_1_8rem]">
          <h1 id={STAGE_HEADING_ID} tabindex="-1" class="min-w-0 focus:outline-none">
            <Keyed key={node().id}>
              {() => (
                <EditableText
                  ref={(given) => {
                    title = given;
                  }}
                  value={node().title}
                  editable={titleEditable()}
                  label={config.strings.titleLabel}
                  hint={config.strings.clickToRename}
                  textClass="text-2xl font-semibold"
                  onChange={rename}
                />
              )}
            </Keyed>
          </h1>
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
          {() => <CardToolbar shell={shell} node={node()} size="full" />}
        </Keyed>
        {props.trailing?.()}
      </header>
      {props.banner?.()}
      <div class={cn("relative flex min-h-0 flex-1 flex-col", mark() === "trash" && trashRing)}>
        <Show when={mark() === "trash"}>
          <TrashDropOverlay label={config.strings.dropToTrash} />
        </Show>
        {props.overlay?.()}
        <Keyed key={node().id}>
          {(id) => (
            <div
              ref={setBody}
              data-stage-body=""
              {...bodyDrop()}
              class={cn(stageBody, stage.zoomClass)}
            >
              <CardView
                shell={shell}
                node={node()}
                size="full"
                recommended
                layout={(spec) => (
                  <CardLayout shell={shell} ownerId={id} spec={spec} tileLimit={stage.tileLimit} />
                )}
              />
            </div>
          )}
        </Keyed>
      </div>
    </main>
  );
}
