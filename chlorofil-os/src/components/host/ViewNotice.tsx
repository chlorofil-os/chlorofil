import { CARD_ATTR, type CardNode, SIZE_ATTR } from "@/core";
import { resolveIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import { VIEW_BOX, viewNotice } from "@/shell-common/cardViewParts";
import type { ShellStrings } from "@/shell-common/strings";
import type { HostSize, ViewSource } from "@/shell-common/viewMount";

/**
 * What shows in place of the view of a card the registry cannot render (spec 02-card-types §2.1
 * data lifecycle): its type is not registered, or its data is invalid at thumbnail size.
 */
export function ViewNotice({
  node,
  size,
  source,
  strings,
}: {
  node: CardNode;
  size: HostSize;
  source: ViewSource<HostSize>;
  strings: ShellStrings;
}) {
  const notice = viewNotice(source, node.type, size, strings);
  if (!notice) return null;
  const compact = size === "thumbnail";
  const Icon = resolveIcon({ name: notice.icon });
  return (
    <div className={VIEW_BOX}>
      <div {...{ [CARD_ATTR]: node.id, [SIZE_ATTR]: size }} className={VIEW_BOX}>
        <div
          className={cn(
            "flex flex-col items-center justify-center text-center",
            compact ? "h-full gap-2 p-2" : "gap-3 p-6",
          )}
        >
          <Icon size={compact ? 24 : 32} aria-hidden="true" className={notice.tone} />
          <p
            className={cn(
              "font-medium",
              source.kind === "invalid" ? "text-destructive" : "text-foreground",
            )}
          >
            {notice.title}
          </p>
          {notice.body ? (
            <p className="max-w-prose text-sm text-muted-foreground">{notice.body}</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
