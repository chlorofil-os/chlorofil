/** `ctx.confirm` and `ctx.pick` for one view mount (spec 03-views §1.7). */
import { type ReactNode, useCallback, useId, useMemo, useState } from "react";
import type { ConfirmOptions, PickOptions, PickValue } from "@/core";
import { ConfirmDialog, Menu } from "@/components/ui";
import { pickEntries } from "@/shell-common/cardViewParts";
import {
  confirmShown,
  createPromptSlot,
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
interface ViewPrompts {
  readonly confirm: (request: ConfirmOptions, signal: AbortSignal) => Promise<boolean>;
  readonly pick: (
    anchor: HTMLElement,
    options: PickOptions,
    signal: AbortSignal,
  ) => Promise<PickValue | null>;
  readonly element: ReactNode;
}

/**
 * The view mount's confirmation and picker. Its functions are stable, so they do not remount the
 * view.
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
          entries={pickEntries(pickAsk)}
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
