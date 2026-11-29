/**
 * The React shell's `ctx.confirm` and `ctx.pick` for one view mount (spec 03-views §1.7, decision
 * 195): the shared prompt slots (shell-common/viewPrompts.ts) drawn with the shell's own
 * `ConfirmDialog` and `Menu`.
 */
import { type ReactNode, useCallback, useId, useMemo, useState } from "react";
import type { ConfirmOptions, PickOptions, PickValue } from "@/core";
import { ConfirmDialog, Menu, type MenuEntry } from "@/components/ui";
import {
  confirmShown,
  createPromptSlot,
  pickKey,
  pickLabelOf,
  selectedPickKey,
} from "@/shell-common/viewPrompts";
import type { ShellStrings } from "@/shell-common/strings";

interface ConfirmAsk {
  readonly request: ConfirmOptions;
  readonly answer: (yes: boolean) => void;
}

interface PickAsk {
  readonly anchor: HTMLElement;
  readonly options: PickOptions;
  readonly answer: (value: PickValue | null) => void;
}

/** What a view mount hands `ContextHost`, and the prompts to render beside its box. */
export interface ViewPrompts {
  readonly confirm: (request: ConfirmOptions, signal: AbortSignal) => Promise<boolean>;
  readonly pick: (
    anchor: HTMLElement,
    options: PickOptions,
    signal: AbortSignal,
  ) => Promise<PickValue | null>;
  readonly element: ReactNode;
}

/**
 * The view mount's confirmation (a `ConfirmDialog`: Cancel focused, Escape and the backdrop
 * cancel) and picker (a `Menu` of `menuitemradio` items under the anchor, the selected one checked
 * and focused; Escape, a press outside and Tab answer null). Stable functions for the mount.
 */
export function useViewPrompts(strings: ShellStrings): ViewPrompts {
  const [confirmAsk, setConfirmAsk] = useState<ConfirmAsk | null>(null);
  const [pickAsk, setPickAsk] = useState<PickAsk | null>(null);
  const slots = useMemo(
    () => ({ confirm: createPromptSlot(false), pick: createPromptSlot<PickValue | null>(null) }),
    [],
  );
  const menuId = useId();
  const confirm = useCallback(
    (request: ConfirmOptions, signal: AbortSignal) =>
      slots.confirm.open(signal, (answer) => {
        const ask = { request, answer };
        setConfirmAsk(ask);
        return () => setConfirmAsk((open) => (open === ask ? null : open));
      }),
    [slots],
  );
  const pick = useCallback(
    (anchor: HTMLElement, options: PickOptions, signal: AbortSignal) =>
      slots.pick.open(signal, (answer) => {
        const ask = { anchor, options, answer };
        setPickAsk(ask);
        return () => setPickAsk((open) => (open === ask ? null : open));
      }),
    [slots],
  );
  const shown = confirmAsk && confirmShown(strings, confirmAsk.request);
  const element = (
    <>
      {confirmAsk && shown ? (
        <ConfirmDialog
          open
          title={shown.title}
          message={shown.message}
          confirmLabel={shown.confirmLabel}
          cancelLabel={shown.cancelLabel}
          destructive={shown.destructive}
          onConfirm={() => confirmAsk.answer(true)}
          onCancel={() => confirmAsk.answer(false)}
        />
      ) : null}
      {pickAsk ? (
        <Menu
          id={menuId}
          label={pickLabelOf(strings, pickAsk.options)}
          entries={pickAsk.options.items.map(
            (item, i): MenuEntry => ({
              kind: "item",
              key: pickKey(i),
              label: item.label,
              role: "menuitemradio",
              checked: item.value === pickAsk.options.selected,
              ...(item.description ? { description: item.description } : {}),
              ...(item.disabled ? { disabled: true } : {}),
              onSelect: () => pickAsk.answer(item.value),
            }),
          )}
          anchor={pickAsk.anchor}
          initialKey={selectedPickKey(pickAsk.options)}
          opener={pickAsk.anchor}
          onClose={(reason) => {
            if (reason !== "select") pickAsk.answer(null);
          }}
        />
      ) : null}
    </>
  );
  return { confirm, pick, element };
}
