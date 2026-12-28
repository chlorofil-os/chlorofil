/**
 * Quick switcher rows (spec 05-shell §2.7, §7): a card or a command option with its match in bold,
 * and the labelled groups they sit in.
 */
import type { ReactNode } from "react";
import { SquareTerminal } from "lucide-react";
import { selectSummary, type WorkspaceState } from "@/core";
import { useWorkspace } from "@/bindings/react";
import { typeIconFor } from "@/components/typeIcon";
import { SummaryBadge } from "@/components/ui";
import { cn } from "@/lib/cn";
import { menuGroupLabel } from "@/shell-common/classes";
import type { ShellStrings } from "@/shell-common/strings";
import { cardOptionName, commandName, type Highlight, type Option } from "@/shell-common/switcher";

/** A labelled `group` of options (Recent, Pinned, In content, Commands); title matches are not. */
export function Wrap({ label, children }: { label: string; children: ReactNode }) {
  if (!label) return <>{children}</>;
  return (
    <div role="group" aria-label={label}>
      <div aria-hidden="true" className={menuGroupLabel}>
        {label}
      </div>
      {children}
    </div>
  );
}

/** `text` with `match` in `font-semibold`. */
function Marked({ text, match }: { text: string; match: Highlight | undefined }) {
  if (!match) return <>{text}</>;
  const end = match.start + match.length;
  return (
    <>
      {text.slice(0, match.start)}
      <span className="font-semibold">{text.slice(match.start, end)}</span>
      {text.slice(end)}
    </>
  );
}

/**
 * A card is named "<title>, in <parent path>" (root has no location), never with a display
 * number; a content match adds its snippet below the title. The location truncates from the
 * start, so the nearest ancestors stay visible (spec 05-shell §2.7). A command is named "<title> ·
 * <target>".
 */
export function SwitcherOption({
  id,
  option,
  active,
  strings,
  onHover,
  onChoose,
}: {
  id: string;
  option: Option;
  active: boolean;
  strings: ShellStrings;
  onHover: () => void;
  onChoose: () => void;
}) {
  const row = cn(
    "flex cursor-pointer items-start gap-2.5 rounded-sm px-3 py-2",
    active && "bg-accent text-accent-foreground",
  );
  const muted = active ? "text-accent-foreground" : "text-muted-foreground";
  if (option.kind === "command") {
    const { command } = option;
    return (
      <div
        id={id}
        role="option"
        aria-selected={active}
        aria-label={commandName(command)}
        onPointerMove={onHover}
        onClick={onChoose}
        className={row}
      >
        <SquareTerminal
          size={16}
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-muted-foreground"
        />
        <div className="min-w-0 flex-1 truncate text-sm text-foreground">
          <Marked text={command.title} match={command.match} />
          {command.target ? <span className={muted}> · {command.target}</span> : null}
        </div>
      </div>
    );
  }
  const { node, location, current, match, snippet } = option;
  const Icon = typeIconFor(node);
  const title = node.title;
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      aria-label={cardOptionName(option, strings)}
      onPointerMove={onHover}
      onClick={onChoose}
      className={row}
    >
      <Icon size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 truncate text-sm text-foreground">
            {snippet === undefined ? <Marked text={title} match={match} /> : title}
          </span>
          {current ? (
            <span className="shrink-0 rounded-sm bg-primary px-1.5 text-[11px] font-medium text-primary-foreground">
              {strings.switcherCurrent}
            </span>
          ) : null}
          <OptionBadge cardId={node.id} />
        </div>
        {snippet === undefined ? null : (
          <div className={cn("truncate text-xs", muted)}>
            <Marked text={snippet} match={match} />
          </div>
        )}
        {location ? (
          <div className={cn("truncate text-left text-xs [direction:rtl]", muted)}>
            <span dir="ltr" className="[unicode-bidi:isolate]">
              {location}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** A card option's summary badge (spec 05-shell §4.11), after its title. */
function OptionBadge({ cardId }: { cardId: string }) {
  const summary = useWorkspace((state: WorkspaceState) => selectSummary(state.tree, cardId));
  return <SummaryBadge summary={summary} className="ml-auto" />;
}
