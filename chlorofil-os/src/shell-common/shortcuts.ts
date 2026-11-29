/**
 * The shortcut list's rows (spec 05-shell §6.2), framework-free for every shell: one row per
 * binding of the key controller's `KEYMAP` (generated from it, so the list cannot drift) and the
 * shell's own chords handled elsewhere (tile Open, the card menu, pin reorder), grouped and worded
 * by the shell's `strings` (key-cap names included), with the platform's modifier names (⌘ ⌥ ⇧ on
 * macOS and iOS).
 */
import {
  isApplePlatform,
  KEYMAP,
  type ShortcutGroup,
  type ShortcutName,
} from "@/core/browser/keys";
import type { ShellStrings } from "./strings";

/** One row: the chord as shown, what it does, and whether it comes from `KEYMAP`. */
export interface ShortcutRow {
  readonly keys: string;
  readonly label: string;
  readonly keymap: boolean;
}

export interface ShortcutSection {
  readonly group: ShortcutGroup;
  readonly label: string;
  readonly rows: readonly ShortcutRow[];
}

const GROUPS: readonly ShortcutGroup[] = ["navigation", "editing", "panels"];

/** `KeyboardEvent.code` and `key` values as a key cap shows them; Escape is worded (`keyNames`). */
const KEY_NAMES: Readonly<Record<string, string>> = {
  Backslash: "\\",
  Slash: "/",
  Comma: ",",
  Period: ".",
  BracketLeft: "[",
  BracketRight: "]",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};

/** A chord as shown: modifiers then the key, `+`-joined off Apple platforms, worded by `names`. */
function chord(
  apple: boolean,
  names: ShellStrings["keyNames"],
  { mod, alt, shift, key }: { mod?: boolean; alt?: boolean; shift?: boolean; key: string },
): string {
  const parts = [
    ...(mod ? [apple ? "⌘" : names.ctrl] : []),
    ...(alt ? [apple ? "⌥" : names.alt] : []),
    ...(shift ? [apple ? "⇧" : names.shift] : []),
    key === "Escape"
      ? names.escape
      : (KEY_NAMES[key] ?? (key.length === 1 ? key.toUpperCase() : key)),
  ];
  return parts.join(apple ? "" : "+");
}

/**
 * The list's sections in order (Navigation, Editing, Panels): every `KEYMAP` binding, then the
 * shell chords of the group. A binding of a printable character that needs Shift (`?`) shows the
 * character alone.
 */
export function shortcutSections(
  strings: ShellStrings,
  apple: boolean = isApplePlatform(),
): ShortcutSection[] {
  const names = strings.keyNames;
  const extra: Readonly<Record<ShortcutGroup, readonly ShortcutRow[]>> = {
    navigation: [
      { keys: strings.keyNames.enterSpace, label: strings.shortcutOpenCard, keymap: false },
    ],
    editing: [
      {
        keys: chord(apple, names, { shift: true, key: "F10" }),
        label: strings.shortcutCardMenu,
        keymap: false,
      },
    ],
    panels: [
      {
        keys: ["ArrowUp", "ArrowDown"]
          .map((key) => chord(apple, names, { alt: true, shift: true, key }))
          .join(" / "),
        label: strings.shortcutReorderPins,
        keymap: false,
      },
    ],
  };
  return GROUPS.map((group) => ({
    group,
    label: strings.shortcutGroups[group],
    rows: [...keymapRows(group, apple, strings), ...extra[group]],
  }));
}

/**
 * The keymap's rows of `group`, one per binding name: the chords of bindings sharing a name
 * (Ctrl+/ and ? both show the list) join with " / " on one row.
 */
function keymapRows(group: ShortcutGroup, apple: boolean, strings: ShellStrings): ShortcutRow[] {
  const names = strings.keyNames;
  const byName = new Map<ShortcutName, string[]>();
  for (const b of KEYMAP) {
    if (b.group !== group) continue;
    const key = b.code ?? b.key ?? "";
    const printable = key.length === 1 && !/[a-z]/i.test(key);
    const keys = chord(apple, names, {
      ...(b.mod ? { mod: true } : {}),
      ...(b.alt ? { alt: true } : {}),
      ...(b.shift && !printable ? { shift: true } : {}),
      key,
    });
    const chords = byName.get(b.name);
    if (chords) chords.push(keys);
    else byName.set(b.name, [keys]);
  }
  return [...byName].map(([name, chords]) => ({
    keys: chords.join(" / "),
    label: strings.shortcutLabels[name],
    keymap: true,
  }));
}

/**
 * The key of the global Ctrl/Cmd chord of `KEYMAP` that calls `tool` with no arguments, as a menu
 * hint shows it after the modifier ("K", "\\", "/"), or `undefined` when there is none.
 */
export function modKeyOf(tool: string): string | undefined {
  const binding = KEYMAP.find((b) => b.tool === tool && b.mod && b.global && !b.args);
  const key = binding?.code ?? binding?.key;
  if (key === undefined) return undefined;
  return KEY_NAMES[key] ?? key.toUpperCase();
}
