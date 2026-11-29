import { useId, useRef } from "react";
import { Check, Copy } from "lucide-react";
import { type CardId, getCardType, selectNode, selectReadOnly } from "@/core";
import { copyText } from "@/core/browser/history";
import { useFlash } from "@/components/hooks";
import { Button, IconButton, Modal } from "@/components/ui";
import { useWorkspace, useWorkspaceTree } from "@/bindings/react";
import { FieldsForm } from "@/components/FieldsForm";
import { CardViewHost } from "@/components/host/CardViewHost";
import { settingsRows, settingsTitle } from "@/shell-common/settings";
import type { ShellConfig } from "@/shell-common/strings";

/**
 * Settings dialog (spec 05-shell §4.4), opened by `ui.settings.open` (card menu "Settings"): the
 * fixed rows the type's `settingsRows` names, in its order (default all: UUID with a copy button,
 * type label, display number, home path, child and descendant counts, the link cards pointing at
 * this card), then the runtime fields form when the parent's `fieldsFor` gives the card's type a
 * schema (spec 03-views §3.4, decision 166), then the type's `views.settings` if it has one. The
 * number row drops under `chrome.numbers: false` or `display.number: false`, the UUID row under
 * `chrome.cardIds: false` or `display.cardId: false`. Closes on Escape, the backdrop or Close;
 * focus returns to where it was (the card menu's opener).
 */
export function CardSettings({
  cardId,
  config,
  onClose,
}: {
  cardId: CardId;
  config: ShellConfig;
  onClose: () => void;
}) {
  const tree = useWorkspaceTree();
  const state = useWorkspace((s) => s);
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [copied, flashCopied] = useFlash(2000);
  const node = selectNode(tree, cardId);
  if (!node) return null;
  const { strings } = config;
  const def = getCardType(node.type);
  const rows = settingsRows(config, tree, node);
  return (
    <Modal open onDismiss={onClose} labelledBy={titleId} initialFocusRef={closeRef}>
      <h2 id={titleId} className="text-lg font-semibold text-foreground">
        {settingsTitle(node)}
      </h2>
      {rows.length > 0 ? (
        <dl className="mt-4 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
          {rows.map(({ row, label, value }) => {
            if (row !== "uuid") {
              return (
                <div key={row} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 break-words text-foreground">{value}</dd>
                </div>
              );
            }
            return (
              <div key={row} className="contents">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="flex min-w-0 items-center gap-1">
                  <span
                    data-settings-uuid=""
                    className="min-w-0 truncate font-mono text-xs text-foreground"
                    title={node.id}
                  >
                    {node.id}
                  </span>
                  <IconButton
                    size="xs"
                    icon={copied ? Check : Copy}
                    label={copied ? strings.idCopied : strings.copyId}
                    className="shrink-0"
                    onClick={() => {
                      void copyText(node.id).then((ok) => {
                        if (ok) flashCopied();
                      });
                    }}
                  />
                </dd>
              </div>
            );
          })}
        </dl>
      ) : null}
      <div className="mt-4 empty:hidden">
        <FieldsForm cardId={node.id} readOnly={selectReadOnly(state, node.id)} strings={strings} />
      </div>
      {def?.views.settings ? (
        <div data-chlorofil-card={node.id} className="mt-4 flex flex-col">
          <CardViewHost node={node} size="settings" strings={strings} />
        </div>
      ) : null}
      <div className="mt-6 flex justify-end">
        <Button ref={closeRef} onClick={onClose}>
          Close
        </Button>
      </div>
    </Modal>
  );
}
