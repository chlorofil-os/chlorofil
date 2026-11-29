/**
 * DOM helpers of the Solid shell's components (decision 241): an inline style record as the
 * `style` attribute's text; `MovedInto`, which renders its children in an element moved into an
 * element a card view handed over (`ctx.mountLayout`, `ctx.renderTile`, `ctx.mountChildIcons`),
 * as Vue's `Teleport` and React's `createPortal` do, from inside a wrapper that stays where Solid
 * put it, so Solid never removes a node it no longer holds; and `Keyed`, which renders its
 * children afresh whenever `key` changes (Svelte's `{#key}`, Vue's `:key`); and `KeyedFor`, a list
 * keyed by each item's key rather than by the item object (Svelte's keyed `{#each}`, Vue's
 * `v-for` with `:key`): the store's items are new objects after every change, and a row must keep
 * its nodes, views and focus while its card stays.
 *
 * @jsxImportSource solid-js
 */
import { type Accessor, createMemo, For, type JSX, onCleanup, untrack } from "solid-js";

/** `style` as an attribute value (`name: value; …`), custom properties included. */
export function styleText(style: Readonly<Record<string, string>> | undefined): string {
  if (!style) return "";
  return Object.entries(style)
    .map(([name, value]) => `${name.startsWith("--") ? name : kebab(name)}: ${value}`)
    .join("; ");
}

/** A camelCase style property as CSS spells it (`gridColumn` → `grid-column`). */
function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/** `children` in an element moved into `target` (read once) while the component lives. */
export function MovedInto(props: { target: HTMLElement; children?: JSX.Element }): JSX.Element {
  const target = untrack(() => props.target);
  let moved: HTMLElement | undefined;
  onCleanup(() => {
    queueMicrotask(() => moved?.remove());
  });
  return (
    <div class="contents">
      <div
        ref={(el) => {
          moved = el;
          target.append(el);
        }}
        class="contents"
      >
        {props.children}
      </div>
    </div>
  );
}

/** `children(key)` rendered afresh, its owner disposed, whenever `key` changes (by `===`). */
export function Keyed<K>(props: { key: K; children: (key: K) => JSX.Element }): JSX.Element {
  const key = createMemo(() => props.key);
  const view = createMemo(() => {
    const now = key();
    return untrack(() => props.children(now));
  });
  return <>{view()}</>;
}

/**
 * `children` for each of `each`, one per key `by` gives (unique), kept while its key stays: the
 * item an accessor of the latest item with that key, the index the key's place.
 */
export function KeyedFor<T>(props: {
  each: readonly T[];
  by: (item: T) => string | number;
  children: (item: Accessor<T>, index: Accessor<number>) => JSX.Element;
}): JSX.Element {
  const byKey = createMemo(() => new Map(props.each.map((item) => [props.by(item), item])));
  const keys = createMemo(() => props.each.map((item) => props.by(item)));
  return (
    <For each={keys()}>
      {(key, index) => {
        let last = untrack(byKey).get(key) as T;
        const item = createMemo(() => {
          const now = byKey().get(key);
          if (now !== undefined) last = now;
          return last;
        });
        return props.children(item, index);
      }}
    </For>
  );
}
