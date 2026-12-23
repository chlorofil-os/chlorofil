import {
  forwardRef,
  type KeyboardEvent,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { capTitleDraft, MAX_TITLE_LENGTH } from "@/core";
import { cn } from "@/lib/cn";
import { activeFocusTarget, type FocusTarget } from "@/lib/dom";

interface EditableTextProps {
  value: string;
  onChange: (next: string) => void;
  editable?: boolean;
  className?: string;
  /** On the displayed text, so `aria-labelledby` can point at the title. */
  id?: string;
  /**
   * The longest draft after trimming (spec 05-shell §4.3); surrounding whitespace does not count.
   */
  maxLength?: number;
  /** The input's accessible name while editing. */
  label?: string;
  /** The displayed text's tooltip. */
  hint?: string;
}

export interface EditableTextHandle {
  startEditing: () => void;
}

/**
 * Enter or blur commits the trimmed draft through `onChange`, an unchanged one too (a commit is the
 * user's choice, spec 05-shell §4.3); a whitespace-only draft reverts without one (DS §2.2).
 * Enter and Escape are consumed: the shell must not also zoom out (spec 05-shell §2.4), and Enter's
 * click must not reopen the editor on the button focus returns to. Focus returns where the edit
 * started (e.g. the Rename button), else to the title itself, never to <body>.
 */
export const EditableText = forwardRef<EditableTextHandle, EditableTextProps>(function EditableText(
  {
    value,
    onChange,
    editable = true,
    className,
    id,
    maxLength = MAX_TITLE_LENGTH,
    label = "Card title",
    hint = "Click to rename",
  },
  ref,
) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const displayRef = useRef<HTMLButtonElement>(null);
  const returnFocusTo = useRef<FocusTarget | null>(null);
  const restoreFocus = useRef(false);

  useImperativeHandle(ref, () => ({
    startEditing: () => {
      if (!editable) return;
      returnFocusTo.current = activeFocusTarget();
      setDraft(null);
      setEditing(true);
    },
  }));

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
      return;
    }
    if (!restoreFocus.current) return;
    restoreFocus.current = false;
    const target = returnFocusTo.current;
    returnFocusTo.current = null;
    (target?.isConnected ? target : displayRef.current)?.focus();
  }, [editing]);

  const commit = () => {
    const next = (draft ?? value).trim();
    setDraft(null);
    if (next) onChange(next);
    setEditing(false);
  };

  const cancel = () => {
    setDraft(null);
    setEditing(false);
  };

  const handleKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      restoreFocus.current = true;
      commit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      restoreFocus.current = true;
      cancel();
    }
  };

  const baseClasses = "block w-full truncate text-left text-sm";

  if (!editable) {
    return (
      <span id={id} className={cn(baseClasses, "text-foreground", className)}>
        {value}
      </span>
    );
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        id={id}
        aria-label={label}
        value={draft ?? value}
        onChange={(e) => setDraft(capTitleDraft(e.target.value, maxLength))}
        onBlur={commit}
        onKeyDown={handleKey}
        className={cn(baseClasses, "bg-transparent text-foreground outline-none", className)}
      />
    );
  }

  return (
    <button
      ref={displayRef}
      type="button"
      id={id}
      onClick={(e) => {
        e.stopPropagation();
        returnFocusTo.current = null;
        setDraft(null);
        setEditing(true);
      }}
      title={hint}
      className={cn(baseClasses, "text-foreground transition-colors hover:text-primary", className)}
    >
      {value}
    </button>
  );
});
