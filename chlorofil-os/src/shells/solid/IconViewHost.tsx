/**
 * A type's own icon view (spec 02-card-types §2.1 `views.icon`, §1.1), as the React shell's
 * `IconViewHost`: the shared mount loop (shell-common/viewMount.ts `mountCardView`) into a
 * container `data-size="icon"` with the classes of the shell's default icon (`boxClass`). The
 * `children`, the shell's default icon, show instead when the type has no icon view, while a lazy
 * one loads, and in place of one that fails: the cell has no room for the render-failure message
 * (rule 5); the failure still reaches `onViewError`.
 *
 * @jsxImportSource solid-js
 */
import {
  createEffect,
  createMemo,
  createSignal,
  type JSX,
  onCleanup,
  Show,
  untrack,
} from "solid-js";
import type { CardNode, Disposable } from "@/core";
import { iconViewOf, mountCardView } from "@/shell-common/viewMount";
import type { SolidShell } from "./shell";
import { useLoadedView } from "./views";

const NO_CHILDREN: Disposable = { unmount: () => undefined };

export function IconViewHost(props: {
  shell: SolidShell;
  node: CardNode;
  boxClass: string;
  children?: JSX.Element;
}): JSX.Element {
  const { shell } = props;
  const loaded = useLoadedView(
    shell,
    () => iconViewOf(props.node),
    () => ({ id: props.node.id, size: "icon" }),
  );
  const [failed, setFailed] = createSignal(false);
  const [box, setBox] = createSignal<HTMLElement>();
  const view = createMemo(() => {
    const now = loaded();
    return now && now !== "loading" && !(now instanceof Error) ? now : undefined;
  });
  const cardId = createMemo(() => props.node.id);
  createEffect(() => {
    const el = box();
    const id = cardId();
    const shown = view();
    if (!el || !shown) return;
    const stop = untrack(() => {
      const { store, registry } = shell.context;
      return mountCardView({
        host: {
          store,
          registry,
          dev: import.meta.env.DEV,
          ...(shell.views.onViewError ? { onViewError: shell.views.onViewError } : {}),
          mountLayout: () => NO_CHILDREN,
          mountChildIcons: () => NO_CHILDREN,
        },
        id,
        size: "icon",
        view: shown,
        box: el,
        className: props.boxClass,
        onError: () => {
          setFailed(true);
        },
      });
    });
    onCleanup(stop);
  });
  return (
    <Show when={view() && !failed()} fallback={props.children}>
      <span ref={setBox} class="contents" />
    </Show>
  );
}
