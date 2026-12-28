import { useId, useRef } from "react";
import { type CardId, getCardType, selectNode } from "@/core";
import { Button, Modal } from "@/components/ui";
import { useWorkspaceTree } from "@/bindings/react";
import { FieldsForm } from "@/components/FieldsForm";
import { CardViewHost } from "@/components/host/CardViewHost";
import { settingsRows, settingsTitle } from "@/shell-common/settings";
import type { ShellConfig } from "@/shell-common/strings";
import { CopyIdButton } from "./CopyIdButton";

/**
 * Settings dialog (spec 05-shell §4.4): the fixed rows (`settingsRows`), the runtime fields form
 * when the parent gives the card's type a schema, then the type's `views.settings`.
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
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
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
          {rows.map(({ row, label, value }) => (
            <div key={row} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              {row === "uuid" ? (
                <dd className="flex min-w-0 items-center gap-1">
                  <span
                    data-settings-uuid=""
                    className="min-w-0 truncate font-mono text-xs text-foreground"
                    title={node.id}
                  >
                    {node.id}
                  </span>
                  <CopyIdButton id={node.id} strings={strings} />
                </dd>
              ) : (
                <dd className="min-w-0 break-words text-foreground">{value}</dd>
              )}
            </div>
          ))}
        </dl>
      ) : null}
      <div className="mt-4 empty:hidden">
        <FieldsForm cardId={node.id} strings={strings} />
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
