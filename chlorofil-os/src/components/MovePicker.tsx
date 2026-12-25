import { type KeyboardEvent, useId, useMemo, useRef, useState } from "react";
import { type CardId, selectLocation } from "@/core";
import type { PickerRequest } from "@/shell-common/tools/ui";
import type { CardActions } from "@/components/cardActions";
import { typeIconFor } from "@/components/typeIcon";
import { Button, Modal } from "@/components/ui";
import { fieldInput, focusRing, scrollArea } from "@/shell-common/classes";
import {
  filterPickerRows,
  nextEnabled,
  pickerCall,
  pickerKeyTarget,
  pickerLit,
  pickerReasons,
  pickerRows,
  pickerTitle,
  PICKER_MODES,
  type PickerMode,
} from "@/shell-common/picker";
import { useCommandRegistry, useUiCall, useWorkspaceTree } from "@/bindings/react";
import { cn } from "@/lib/cn";
import { resultText } from "@/shell-common/strings";

/**
 * The Move picker (spec 05-shell §4.5), the touch and keyboard path for moving: a dialog listing
 * every card as an indented tree, each disabled with its reason where the card cannot go (itself
 * and cards inside it, types that do not accept it, links, and in Move mode its current parent,
 * `alreadyThere`). Choosing one appends the card there as its last child (`workspace.card.move`);
 * focus does not move. The Move / Copy toggle (a radio group, arrow keys switch) copies instead
 * (`workspace.card.copy`; the card itself and cards inside it are then allowed). In link mode (spec
 * 04-facts-query §6, no toggle) the chosen card becomes the target of a new link under `parentId`;
 * choosing a link card links to its target. A filter field (APG combobox) narrows the list to
 * titles containing its text, shown flat with their location; Up/Down, Home/End move over enabled
 * rows only, Enter chooses. One row is lit (`pickerLit`): the hovered one, else the active one; a
 * pointer move over an enabled row makes it active. A lit disabled row shows its reason inline, and
 * choosing it puts the reason in the dialog's live line. Worded by the shell's `strings`.
 */
export function MovePicker({
  request,
  actions,
  onClose,
}: {
  request: PickerRequest;
  actions: CardActions;
  onClose: () => void;
}) {
  const tree = useWorkspaceTree();
  const registry = useCommandRegistry();
  const call = useUiCall();
  const { strings } = actions.config;
  const [mode, setMode] = useState<PickerMode>(request.mode);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [hover, setHover] = useState<number | null>(null);
  const titleId = useId();
  const listId = useId();
  const optionId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const modeRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const all = useMemo(() => pickerRows(tree), [tree]);
  const needle = query.trim().toLowerCase();
  const rows = filterPickerRows(all, needle);
  const reasons = pickerReasons(registry, strings, tree, request, mode, rows);
  const first = nextEnabled(reasons, 0, 1, 0);
  const [picked, setPicked] = useState<CardId | null>(null);
  const pickedAt = rows.findIndex((r) => r.node.id === picked);
  const activeIndex = pickedAt >= 0 && reasons[pickedAt] === null ? pickedAt : first;
  const activeRow = rows[activeIndex];
  const title = pickerTitle(strings, tree, request, mode);

  const choose = (index: number) => {
    const row = rows[index];
    const reason = reasons[index];
    if (!row) return;
    if (reason) {
      setError(reason);
      return;
    }
    const { tool, args } = pickerCall(request, mode, row.node.id);
    void call(tool, args).then((result) => {
      if (result.isError) setError(resultText(strings, result) ?? "");
      else onClose();
    });
  };

  const show = (index: number) => {
    const row = rows[index];
    if (!row) return;
    setPicked(row.node.id);
    setHover(null);
    setError("");
    document.getElementById(`${optionId}-${index}`)?.scrollIntoView({ block: "nearest" });
  };

  const onInputKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const target = pickerKeyTarget(reasons, activeIndex, e.key);
    if (target !== undefined) {
      e.preventDefault();
      show(target);
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      choose(activeIndex);
    }
  };

  const onModeKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const next = mode === "move" ? "copy" : "move";
    setMode(next);
    setError("");
    modeRefs.current[PICKER_MODES.indexOf(next)]?.focus();
  };

  return (
    <Modal
      open
      onDismiss={onClose}
      labelledBy={titleId}
      placement="top"
      initialFocusRef={inputRef}
      className="p-0"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
        <h2 id={titleId} className="shrink-0 truncate text-lg font-semibold text-foreground">
          {title}
        </h2>
        {request.mode === "link" ? null : (
          <div
            role="radiogroup"
            aria-label={strings.pickerMode}
            className="inline-flex shrink-0 self-start rounded-sm border border-border p-0.5"
          >
            {PICKER_MODES.map((value, i) => (
              <button
                key={value}
                ref={(el) => {
                  modeRefs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={mode === value}
                tabIndex={mode === value ? 0 : -1}
                onClick={() => {
                  setMode(value);
                  setError("");
                }}
                onKeyDown={onModeKey}
                className={cn(
                  "rounded-sm px-3 py-1 text-sm font-medium transition-colors",
                  focusRing,
                  mode === value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {value === "move" ? strings.pickerMove : strings.pickerCopy}
              </button>
            ))}
          </div>
        )}
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={strings.pickerFilter}
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeRow ? `${optionId}-${activeIndex}` : undefined}
          placeholder={strings.pickerFilter}
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.currentTarget.value);
            setPicked(null);
            setError("");
          }}
          onKeyDown={onInputKey}
          className={cn(fieldInput, "w-full shrink-0")}
        />
        <div
          id={listId}
          role="listbox"
          aria-label={strings.pickerList}
          onMouseLeave={() => setHover(null)}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto rounded-sm border border-border py-1",
            scrollArea,
          )}
        >
          {rows.map(({ node, depth }, i) => {
            const Icon = typeIconFor(node);
            const reason = reasons[i] ?? null;
            const location = selectLocation(tree, node.id);
            const lit = i === pickerLit(activeIndex, hover);
            const shown = reason !== null && lit;
            return (
              <div
                key={node.id}
                id={`${optionId}-${i}`}
                role="option"
                aria-selected={i === activeIndex}
                aria-disabled={reason !== null ? "true" : undefined}
                aria-label={
                  location ? `${node.title} ${strings.pickerRowIn} ${location}` : node.title
                }
                aria-description={reason ?? undefined}
                title={reason ?? undefined}
                data-picker-id={node.id}
                onPointerMove={() => {
                  if (hover === i) return;
                  setHover(i);
                  if (reason === null) setPicked(node.id);
                }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (reason === null) setPicked(node.id);
                  choose(i);
                }}
                style={{ paddingLeft: 12 + (needle ? 0 : depth * 16) }}
                className={cn(
                  "flex min-h-8 cursor-default items-center gap-2 py-1 pr-3 text-sm [@media(pointer:coarse)]:min-h-11",
                  lit && "bg-accent",
                  reason !== null ? "text-muted-foreground" : "text-foreground",
                )}
              >
                <Icon size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
                <span className="min-w-0 truncate">{node.title}</span>
                {needle && location ? (
                  <span className="min-w-0 shrink truncate text-xs text-muted-foreground">
                    {location}
                  </span>
                ) : null}
                {shown ? (
                  <span data-picker-reason="" className="ml-auto shrink-0 text-xs italic">
                    {reason}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
        <p aria-live="polite" className="shrink-0 text-sm text-destructive empty:hidden">
          {error}
        </p>
        <div className="flex shrink-0 justify-end">
          <Button onClick={onClose}>{strings.cancel}</Button>
        </div>
      </div>
    </Modal>
  );
}
