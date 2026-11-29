/**
 * Views for cards the registry cannot render normally (spec 02-card-types §2.1 data lifecycle): an
 * **Unknown type** (not registered in this build; data kept untouched, Add disabled) and **Invalid
 * data** (fails the type's `isValid`; raw JSON read-only plus "Reset to default" after a
 * confirmation). The shell mounts them in place of the type's views, with its wording (`strings`,
 * spec 05-shell §1.2).
 */
import { type ReactNode, useState } from "react";
import { FileQuestion, FileWarning } from "lucide-react";
import type { FullContext, ThumbnailContext } from "@/core";
import { Button, type IconComponent, ViewConfirmDialog } from "@/components/ui";
import { scrollArea } from "@/shell-common/classes";
import { cn } from "@/lib/cn";
import { fill, type ShellStrings } from "@/shell-common/strings";

export function UnknownTypeThumbnail({
  ctx,
  strings,
}: {
  ctx: ThumbnailContext;
  strings: ShellStrings;
}) {
  const title = fill(strings.unknownTypeTitle, { type: ctx.meta.type });
  return <Notice Icon={FileQuestion} title={title} compact />;
}

export function UnknownTypeFull({ ctx, strings }: { ctx: FullContext; strings: ShellStrings }) {
  const type = ctx.meta.type;
  return (
    <Notice Icon={FileQuestion} title={fill(strings.unknownTypeTitle, { type })}>
      {fill(strings.unknownTypeBody, { type })}
    </Notice>
  );
}

export function InvalidDataThumbnail({ strings }: { strings: ShellStrings }) {
  return <Notice Icon={FileWarning} title={strings.invalidDataTitle} tone="destructive" compact />;
}

/**
 * The stored data as read-only JSON, and a reset to the type's default data after confirming in a
 * `<dialog>` inside the view (`ViewConfirmDialog`, spec 03-views §1 rule 8).
 */
export function InvalidDataFull({
  ctx,
  label,
  defaultData,
  strings,
}: {
  ctx: FullContext;
  /** The type's label; the shell passes it with `defaultData` (views do not read the registry). */
  label: string;
  defaultData: () => unknown;
  strings: ShellStrings;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <Notice Icon={FileWarning} title={strings.invalidDataTitle} tone="destructive">
        {fill(strings.invalidDataBody, { type: label })}
      </Notice>
      <pre
        aria-label={strings.storedData}
        className={cn(
          "max-h-96 overflow-auto rounded-lg border border-border bg-muted p-4 font-mono text-xs text-foreground",
          scrollArea,
        )}
      >
        {JSON.stringify(ctx.data, null, 2)}
      </pre>
      <div>
        <Button onClick={() => setConfirming(true)}>{strings.resetData}</Button>
      </div>
      <ViewConfirmDialog
        open={confirming}
        title={strings.resetDataTitle}
        message={fill(strings.resetDataBody, { type: label })}
        confirmLabel={strings.reset}
        cancelLabel={strings.cancel}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          ctx.setData(defaultData());
        }}
      />
    </div>
  );
}

function Notice({
  Icon,
  title,
  tone = "muted",
  compact = false,
  children,
}: {
  Icon: IconComponent;
  title: string;
  tone?: "muted" | "destructive";
  compact?: boolean;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "h-full gap-2 p-2" : "gap-3 p-6",
      )}
    >
      <Icon
        size={compact ? 24 : 32}
        aria-hidden="true"
        className={tone === "destructive" ? "text-destructive" : "text-muted-foreground"}
      />
      <p
        className={cn(
          "font-medium",
          tone === "destructive" ? "text-destructive" : "text-foreground",
        )}
      >
        {title}
      </p>
      {children ? <p className="max-w-prose text-sm text-muted-foreground">{children}</p> : null}
    </div>
  );
}
