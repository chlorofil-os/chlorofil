/**
 * The copy-link fallback (spec 06-persistence-sync §9.3), as the React shell's
 * `ShareFallbackDialog`: the clipboard API is unavailable (a plain-http origin), so the link shows
 * selected in a read-only input to copy by hand, with Close.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, type JSX } from "solid-js";
import { cn } from "@/lib/cn";
import { fieldInput } from "@/shell-common/classes";
import type { ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { selectInput } from "@/shell-common/inputEvents";
import { ModalDialog } from "./ModalDialog";

export function ShareFallbackDialog(props: {
  url: string;
  strings: ShellStrings;
  onClose: () => void;
}): JSX.Element {
  const titleId = createUniqueId();
  const noteId = createUniqueId();
  let input: HTMLInputElement | undefined;
  const close = () => {
    props.onClose();
  };
  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={noteId}
      initialFocus={() => {
        input?.select();
        return input;
      }}
      onDismiss={close}
    >
      <h2 id={titleId} class="text-lg font-semibold text-foreground">
        {props.strings.copyLinkTitle}
      </h2>
      <input
        ref={input}
        readonly
        aria-label={props.strings.linkLabel}
        value={props.url}
        class={cn(fieldInput, "mt-3 w-full font-mono")}
        on:focus={selectInput}
      />
      <p id={noteId} class="mt-2 text-sm text-muted-foreground">
        {props.strings.linkNote}
      </p>
      <div class="mt-6 flex justify-end">
        <button type="button" class={textButton()} on:click={close}>
          {props.strings.close}
        </button>
      </div>
    </ModalDialog>
  );
}
