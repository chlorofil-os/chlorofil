/**
 * A quick switcher row (spec 05-shell §2.7, §7), as the React shell's `SwitcherOption`: a card
 * with its type icon, the match in `font-semibold`, "Current", its summary badge and the parent
 * path truncated from the start; or a command with its target. A `role="option"` named as
 * shell-common/switcherView.ts `optionView` gives; the pointer moving over it makes it active, a
 * click chooses it.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX, Match, Show, Switch } from "solid-js";
import { useWorkspace } from "@/bindings/solid";
import { cn } from "@/lib/cn";
import { summaryBadge, summaryBadgeTone } from "@/shell-common/classes";
import type { Option } from "@/shell-common/switcher";
import { type Marked, type OptionView, optionView } from "@/shell-common/switcherView";
import type { SolidShell } from "./shell";
import { Icon } from "./Icon";

/** A view of one kind. */
type ViewOf<K extends OptionView["kind"]> = Extract<OptionView, { kind: K }>;

/** A marked text: before, the match in `font-semibold`, after. */
function MarkedText(props: { text: Marked }): JSX.Element {
  return (
    <>
      {props.text[0]}
      <Show when={props.text[1]}>
        <span class="font-semibold">{props.text[1]}</span>
      </Show>
      {props.text[2]}
    </>
  );
}

export function SwitcherOption(props: {
  shell: SolidShell;
  id: string;
  option: Option;
  active: boolean;
  onHover: () => void;
  onChoose: () => void;
}): JSX.Element {
  const { shell } = props;
  const tree = useWorkspace(shell.context.store, (state) => state.tree);
  const { strings } = shell.context.config;
  const view = createMemo(() => optionView(props.option, tree(), strings));
  const muted = () => (props.active ? "text-accent-foreground" : "text-muted-foreground");
  const command = () => {
    const now = view();
    return now.kind === "command" ? now : null;
  };
  const card = (): ViewOf<"card"> | null => {
    const now = view();
    return now.kind === "card" ? now : null;
  };
  return (
    <div
      id={props.id}
      role="option"
      aria-selected={props.active ? "true" : "false"}
      aria-label={view().label}
      class={cn(
        "flex cursor-pointer items-start gap-2.5 rounded-sm px-3 py-2",
        props.active && "bg-accent text-accent-foreground",
      )}
      on:pointermove={() => {
        props.onHover();
      }}
      on:click={() => {
        props.onChoose();
      }}
    >
      <Switch>
        <Match when={command()}>
          {(shown) => (
            <>
              <Icon
                icon={{ name: "square-terminal" }}
                px={16}
                iconClass="mt-0.5 shrink-0 text-muted-foreground"
                resolver={shell.iconResolver}
              />
              <div class="min-w-0 flex-1 truncate text-sm text-foreground">
                <MarkedText text={shown().title} />
                <Show when={shown().target}>
                  <span class={muted()}> · {shown().target}</span>
                </Show>
              </div>
            </>
          )}
        </Match>
        <Match when={card()}>
          {(shown) => (
            <>
              <Icon
                icon={shown().icon}
                px={16}
                iconClass="mt-0.5 shrink-0 text-muted-foreground"
                resolver={shell.iconResolver}
              />
              <div class="min-w-0 flex-1">
                <div class="flex min-w-0 items-center gap-2">
                  <span class="min-w-0 truncate text-sm text-foreground">
                    <MarkedText text={shown().title} />
                  </span>
                  <Show when={shown().current}>
                    <span class="shrink-0 rounded-sm bg-primary px-1.5 text-[11px] font-medium text-primary-foreground">
                      {strings.switcherCurrent}
                    </span>
                  </Show>
                  <Show when={shown().badge}>
                    {(badge) => (
                      <span
                        data-summary-badge=""
                        title={badge().text}
                        class={cn(summaryBadge, summaryBadgeTone[badge().tone], "ml-auto")}
                      >
                        {badge().text}
                      </span>
                    )}
                  </Show>
                </div>
                <Show when={shown().snippet}>
                  {(snippet) => (
                    <div class={cn("truncate text-xs", muted())}>
                      <MarkedText text={snippet()} />
                    </div>
                  )}
                </Show>
                <Show when={shown().location}>
                  <div class={cn("truncate text-left text-xs [direction:rtl]", muted())}>
                    <span dir="ltr" class="[unicode-bidi:isolate]">
                      {shown().location}
                    </span>
                  </div>
                </Show>
              </div>
            </>
          )}
        </Match>
      </Switch>
    </div>
  );
}
