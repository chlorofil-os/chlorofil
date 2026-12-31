import {
  type MutableRefObject,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useCommandRegistry, useWorkspace } from "@/bindings/react";
import type { CardActions } from "@/components/cardActions";
import type { EditableTextHandle } from "@/components/ui";
import type { CardId, CardNode } from "@/core";
import { cardMotion, holdExit } from "@/shell-common/cardMotion";
import { titleEditable } from "@/shell-common/controls";

/** Whether `node`'s title is a click-to-rename button now (`titleEditable`, decision 326). */
export function useTitleEditable(node: CardNode): boolean {
  const registry = useCommandRegistry();
  return useWorkspace((state) => titleEditable(registry, state, node.id));
}

/** A ref that always holds the latest `value`, for listeners registered once. */
export function useLatest<T>(value: T): MutableRefObject<T> {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/** Runs `onChange(previous)` after a commit in which `value` changed (not on mount). */
export function useValueChange<T>(value: T, onChange: (previous: T) => void): void {
  const previous = useRef(value);
  const latest = useLatest(onChange);
  useEffect(() => {
    const before = previous.current;
    previous.current = value;
    if (before !== value) latest.current(before);
  }, [value, latest]);
}

/**
 * Card move motion inside the element of `ref` while it is mounted, following the element when it
 * mounts later or changes; a change of `scope` (default: the element's `data-chlorofil-card`) is
 * not a move.
 */
export function useCardMotion(ref: RefObject<HTMLElement>, scope?: string): void {
  const latest = useLatest(scope);
  const attached = useRef<{ el: HTMLElement | null; stop?: () => void }>({ el: null });
  useEffect(() => {
    const el = ref.current;
    if (attached.current.el === el) return;
    attached.current.stop?.();
    const options = latest.current === undefined ? {} : { scope: () => latest.current ?? "" };
    attached.current = { el, ...(el ? { stop: cardMotion(el, options) } : {}) };
  });
  useEffect(
    () => () => {
      attached.current.stop?.();
      attached.current = { el: null };
    },
    [],
  );
}

/**
 * Holds the exit copy of the tile in `ref` when it unmounts: a layout-effect cleanup runs before
 * React removes the element and before its views unmount, so the copy shows the tile as it was.
 */
export function useExitCopy(ref: RefObject<HTMLElement>): void {
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (el?.isConnected) holdExit(el);
    };
  }, [ref]);
}

/** `true` for `ms` after `flash()` (e.g. a "copied" confirmation). */
export function useFlash(ms: number): [on: boolean, flash: () => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(timer);
  }, [on, ms]);
  const flash = useCallback(() => setOn(true), []);
  return [on, flash];
}

/**
 * While `active`, a pointer-down outside (`isInside` false) calls `onOutside`. Capture phase; the
 * press still reaches its target.
 */
export function usePointerDownOutside(
  active: boolean,
  isInside: (target: Node) => boolean,
  onOutside: () => void,
): void {
  const latest = useLatest({ isInside, onOutside });
  useEffect(() => {
    if (!active) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && latest.current.isInside(e.target)) return;
      latest.current.onOutside();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [active, latest]);
}

/** A card's editable title, bound for `ui.card.beginRename` while it is mounted. */
export function useTitleBinding(actions: CardActions, id: CardId): RefObject<EditableTextHandle> {
  const titleRef = useRef<EditableTextHandle>(null);
  useEffect(() => actions.bindTitle(id, () => titleRef.current), [actions, id]);
  return titleRef;
}
