import { Check, Copy } from "lucide-react";
import type { CardId } from "@/core";
import { copyText } from "@/core/browser/history";
import { useFlash } from "@/components/hooks";
import { IconButton } from "@/components/ui";
import type { ShellStrings } from "@/shell-common/strings";

/** Copies a card's UUID, and says so for 2s. */
export function CopyIdButton({ id, strings }: { id: CardId; strings: ShellStrings }) {
  const [copied, flashCopied] = useFlash(2000);
  return (
    <IconButton
      size="xs"
      icon={copied ? Check : Copy}
      label={copied ? strings.idCopied : strings.copyId}
      className="shrink-0"
      onClick={() => {
        void copyText(id).then((ok) => {
          if (ok) flashCopied();
        });
      }}
    />
  );
}
