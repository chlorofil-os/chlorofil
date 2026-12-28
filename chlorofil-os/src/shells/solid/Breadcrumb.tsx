/**
 * The card path (spec 05-shell §2.2, 10-shell-conformance §3.4 "Card path"), as the React shell's
 * `WorkspaceBreadcrumb`: root .. current, ancestors as buttons (`data-crumb`), the current card as
 * text (`aria-current="page"`), with `chrome.crumbTrail` the forward trail after it dimmed. Every
 * separator is a crumb menu of the preceding card's children (`CrumbMenu`); folded ancestors sit
 * in a `…` menu of the hidden path. Never wraps; what is shown and folded is crumbs.ts
 * `useBreadcrumb`'s. A crumb navigates as a zoom. The browser keeps its own context menu here.
 * Each crumb is a drop target that appends the dropped card to its card (spec 03-views §4), ringed
 * while it would; every crumb but the current one is spring-loaded: a card drag resting on it zooms
 * there (decision 192).
 *
 * @jsxImportSource solid-js
 */
import { createSignal, type JSX, Show } from "solid-js";
import { useControllerSelect, useWorkspace } from "@/bindings/solid";
import { cn } from "@/lib/cn";
import { NATIVE_MENU_ATTR } from "@/lib/dom";
import { CRUMB_MENU_HEIGHT, type CrumbItem } from "@/shell-common/breadcrumb";
import {
  crumb,
  crumbCurrent,
  crumbForward,
  crumbList,
  crumbMore,
  crumbNav,
  nestRing,
} from "@/shell-common/classes";
import type { Crumb } from "@/shell-common/crumbRow";
import { useBreadcrumb } from "./crumbs";
import { KeyedFor } from "./dom";
import { crumbListeners } from "./drag";
import { useMenuButton } from "./menu";
import type { SolidShell } from "./shell";
import { CrumbMenu } from "./CrumbMenu";
import { PopupMenu } from "./PopupMenu";

/** The crumb of a path item, null for the `…`. */
const crumbOf = (item: CrumbItem<Crumb>): Crumb | null =>
  item.kind === "crumb" ? item.crumb : null;

export function Breadcrumb(props: {
  shell: SolidShell;
  navClass?: string | undefined;
}): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const [nav, setNav] = createSignal<HTMLElement>();
  const [list, setList] = createSignal<HTMLElement>();
  const crumbs = useBreadcrumb(shell, nav, list);
  const more = useMenuButton();
  const navAttrs = { [NATIVE_MENU_ATTR]: "" };
  const navigate = (to: string) => {
    shell.actions.navigate(to);
  };
  const focusId = useWorkspace(shell.context.store, (state) => state.ui.focusId);
  const highlightId = useControllerSelect(shell.drag, (now) => now.nest?.id ?? null);
  const drop = (id: string) => crumbListeners(shell, id, focusId());
  const ringed = (id: string) => (id === highlightId() ? nestRing : undefined);
  const moreOpen = () => {
    const focus = more.open();
    const opener = more.opener();
    return focus && opener ? { focus, opener } : null;
  };
  return (
    <Show when={crumbs.current()}>
      {(current) => (
        <nav
          ref={setNav}
          aria-label={strings.cardPath}
          {...navAttrs}
          class={cn(crumbNav, props.navClass)}
        >
          <ol ref={setList} class={crumbList}>
            <KeyedFor
              each={crumbs.items()}
              by={(item) => (item.kind === "crumb" ? item.crumb.id : "\u0000more")}
            >
              {(item) => (
                <li
                  class={cn(
                    "flex min-w-0 items-center",
                    item().kind === "more" ? "shrink-0" : "shrink-[4]",
                  )}
                >
                  <CrumbMenu shell={shell} at={crumbs.owners(item().at)} />
                  <Show
                    when={crumbOf(item())}
                    fallback={
                      <>
                        <button
                          type="button"
                          {...more.aria()}
                          aria-label={strings.showHiddenPath}
                          title={strings.showHiddenPath}
                          class={crumbMore}
                          on:click={more.click}
                          on:keydown={more.keydown}
                        >
                          …
                        </button>
                        <Show when={moreOpen()} keyed>
                          {(menu) => (
                            <PopupMenu
                              id={more.id}
                              label={strings.hiddenPath}
                              entries={crumbs.moreEntries()}
                              anchor={menu.opener}
                              initialFocus={menu.focus}
                              heightClass={CRUMB_MENU_HEIGHT}
                              opener={menu.opener}
                              resolver={shell.iconResolver}
                              onClose={() => {
                                more.close();
                              }}
                            />
                          )}
                        </Show>
                      </>
                    }
                  >
                    {(shown) => (
                      <button
                        type="button"
                        data-crumb=""
                        title={shown().title}
                        {...drop(shown().id)}
                        class={cn(crumb, ringed(shown().id))}
                        on:click={() => {
                          navigate(shown().id);
                        }}
                      >
                        {shown().title}
                      </button>
                    )}
                  </Show>
                </li>
              )}
            </KeyedFor>
            <li class="flex min-w-0 shrink items-center">
              <CrumbMenu shell={shell} at={crumbs.owners(crumbs.crumbs().length - 1)} />
              <span
                aria-current="page"
                title={current().title}
                {...drop(current().id)}
                class={cn(crumbCurrent, ringed(current().id))}
              >
                {current().title}
              </span>
            </li>
            <KeyedFor each={crumbs.forward()} by={(next) => next.id}>
              {(next, i) => (
                <li class="flex min-w-0 shrink-[8] items-center">
                  <CrumbMenu shell={shell} at={crumbs.owners(crumbs.crumbs().length + i())} />
                  <button
                    type="button"
                    title={next().title}
                    {...drop(next().id)}
                    class={cn(crumbForward, ringed(next().id))}
                    on:click={() => {
                      navigate(next().id);
                    }}
                  >
                    {next().title}
                  </button>
                </li>
              )}
            </KeyedFor>
          </ol>
        </nav>
      )}
    </Show>
  );
}
