/**
 * The single stage (spec 05-shell §1.1, §2.1), as the React shell's `Stage`: the focused card,
 * root included, in the one full-size card frame (spec 02-card-types §1), not a dialog but
 * `<main>` (spec 05-shell §6.1) named by its H1. The title bar (type icon, number, the H1 the stage
 * focuses after a zoom, editable in place, the UUID line with `chrome.cardIdLine`, the card
 * toolbar); a right-click on it opens the card menu at the pointer (spec 05-shell §3),
 * except on an edited title. It is swapped in (`data-zoom-swap`, decision 226). The render
 * functions `leading` and `trailing` take the layout's parts of the bar, `banner` what sits under
 * it, `overlay` what is drawn over the body. The body is the focused card's full view with its
 * recommended actions; a container's layout of its children is `CardLayout`. The body is a fresh
 * element per focused card, so its zoom animation runs once per zoom. Which card shows and where
 * focus goes are the stage controller's (stage.ts). The body is a drop target (spec 03-views §4): a
 * card dropped on it outside any tile goes last into the focused card; the trash's body moves it to
 * the trash, shown by the destructive ring and tint. Its tiles, icon cells, preview rows and layout
 * items move, appear and leave with the card motion (motion.ts, decision 190), a zoom not being a
 * move; the first render of a zoom mounts only the tiles that paint (spec 05-shell §10, stage.ts),
 * the rest after the paint.
 *
 * @jsxImportSource solid-js
 */
import { createSignal, type JSX, Show } from "solid-js";
import { cn } from "@/lib/cn";
import { stageBody, stageFrame, trashRing } from "@/shell-common/classes";
import { showsCardId, showsCardIdLine, shownNumber } from "@/shell-common/strings";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { intoListeners, useDropMark } from "./drag";
import { Keyed } from "./dom";
import { useCardMotion } from "./motion";
import { STAGE_HEADING, type SolidShell } from "./shell";
import { useStage } from "./stage";
import { contextMenuHandlers, type TitleRef, useCapabilities, useTitleBinding } from "./toolbar";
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
  const caps = useCapabilities(shell, node);
  const menuTriggers = contextMenuHandlers(shell, () => node().id);
  const mark = useDropMark(shell, () => node().id);
  const bodyDrop = () => intoListeners(shell, node().id, "stage");
  useCardMotion(main);
  return (
    <main
      ref={setMain}
      aria-labelledby={STAGE_HEADING}
      data-chlorofil-card={node().id}
      class={cn(stageFrame, props.frameClass)}
    >
      <header
        {...barAttrs}
        on:contextmenu={menuTriggers["on:contextmenu"]}
        class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-card px-4 py-3"
      >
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
          <h1 id={STAGE_HEADING} tabindex="-1" class="min-w-0 focus:outline-none">
            <Keyed key={node().id}>
              {() => (
                <EditableText
                  ref={(given) => {
                    title = given;
                  }}
                  value={node().title}
                  editable={caps().canRename}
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
