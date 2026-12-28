/**
 * The Settings dialog (spec 05-shell §4.4), opened by `ui.settings.open` (card menu "Settings"),
 * as the React shell's `CardSettings`: the fixed rows of shell-common/settings.ts (the UUID with a
 * Copy card ID button), the runtime fields form while a schema applies (spec 03-views §3.4), then
 * the type's `views.settings` if it has one. Closes on Escape, the backdrop or Close (focused
 * first); focus returns to where it was. A card that is gone draws nothing.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, type JSX, Show } from "solid-js";
import type { CardId } from "@/core";
import { textButton } from "@/shell-common/dialogParts";
import { useCardSettings } from "./dialogs";
import { KeyedFor } from "./dom";
import type { SolidShell } from "./shell";
import { FieldsForm } from "./FieldsForm";
import { IconButton } from "./IconButton";
import { ModalDialog } from "./ModalDialog";
import { SettingsView } from "./SettingsView";

export function SettingsDialog(props: {
  shell: SolidShell;
  cardId: CardId;
  onClose: () => void;
}): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const settings = useCardSettings(shell, props.cardId);
  const titleId = createUniqueId();
  let closeButton: HTMLButtonElement | undefined;
  const close = () => {
    props.onClose();
  };
  return (
    <Show when={settings.node()}>
      {(node) => (
        <ModalDialog labelledBy={titleId} initialFocus={() => closeButton} onDismiss={close}>
          <h2 id={titleId} class="text-lg font-semibold text-foreground">
            {settings.title()}
          </h2>
          <Show when={settings.rows().length > 0}>
            <dl class="mt-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
              <KeyedFor each={settings.rows()} by={(row) => row.row}>
                {(row) => (
                  <div class="contents">
                    <dt class="text-muted-foreground">{row().label}</dt>
                    <Show
                      when={row().row === "uuid"}
                      fallback={<dd class="min-w-0 break-words text-foreground">{row().value}</dd>}
                    >
                      <dd class="flex min-w-0 items-center gap-1">
                        <span
                          data-settings-uuid=""
                          class="min-w-0 truncate font-mono text-xs text-foreground"
                          title={node().id}
                        >
                          {node().id}
                        </span>
                        <IconButton
                          size="xs"
                          icon={settings.copied() ? "check" : "copy"}
                          label={settings.copied() ? strings.idCopied : strings.copyId}
                          resolver={shell.iconResolver}
                          buttonClass="shrink-0"
                          onPress={settings.copyId}
                        />
                      </dd>
                    </Show>
                  </div>
                )}
              </KeyedFor>
            </dl>
          </Show>
          <div class="mt-4 empty:hidden">
            <FieldsForm shell={shell} cardId={node().id} />
          </div>
          <Show when={settings.view()}>
            {(view) => <SettingsView shell={shell} cardId={node().id} view={view()} />}
          </Show>
          <div class="mt-6 flex justify-end">
            <button ref={closeButton} type="button" class={textButton()} on:click={close}>
              {strings.close}
            </button>
          </div>
        </ModalDialog>
      )}
    </Show>
  );
}
