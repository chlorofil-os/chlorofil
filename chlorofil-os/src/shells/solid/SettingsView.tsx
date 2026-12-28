/**
 * A type's `views.settings` in the Settings dialog (spec 05-shell §4.4), as the React shell's
 * `CardViewHost` at size `settings`: the view loaded (views.ts `useLoadedView`) and mounted with a
 * full context in a `data-chlorofil-card` box (`useMountedView`); a view that fails shows its
 * message.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, createSignal, For, type JSX, Show } from "solid-js";
import { type CardId, type CardView, type FullContext, type Lazy, messageOf } from "@/core";
import { MovedInto } from "./dom";
import { FieldsForm } from "./FieldsForm";
import type { SolidShell } from "./shell";
import { useLoadedView, useMountedView } from "./views";

export function SettingsView(props: {
  shell: SolidShell;
  cardId: CardId;
  view: Lazy<CardView<FullContext>>;
}): JSX.Element {
  const loaded = useLoadedView(
    props.shell,
    () => props.view,
    () => ({ id: props.cardId, size: "full" }),
  );
  const [thrown, setThrown] = createSignal<{ readonly error: unknown } | null>(null);
  const failure = createMemo(() => {
    const now = loaded();
    return thrown() ?? (now instanceof Error ? { error: now } : null);
  });
  const [box, setBox] = createSignal<HTMLElement>();
  const mounted = useMountedView({
    shell: props.shell,
    box,
    id: () => props.cardId,
    size: "full",
    view: () => {
      const view = loaded();
      return view && view !== "loading" && !(view instanceof Error) ? view : undefined;
    },
    onError: (error: unknown) => {
      setThrown({ error });
    },
  });
  return (
    <div data-chlorofil-card={props.cardId} class="mt-4 flex flex-col">
      <Show when={failure()} fallback={<div ref={setBox} class="flex flex-col" />}>
        {(failed) => (
          <p role="alert" class="text-sm text-destructive">
            {messageOf(failed().error)}
          </p>
        )}
      </Show>
      <For each={mounted.forms()}>
        {(entry) => (
          <MovedInto target={entry.el}>
            <FieldsForm shell={props.shell} cardId={props.cardId} />
          </MovedInto>
        )}
      </For>
    </div>
  );
}
