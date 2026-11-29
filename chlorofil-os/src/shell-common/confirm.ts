/**
 * The wording of the command registry's confirmation (spec 07-commands §4) every shell shows, in
 * the shell's `strings` (`confirmTitle`, `confirmCallers`, `confirmRun`, `confirmRunOn`,
 * `confirmOpenLink`): the title, the sentence naming caller, tool and target card (its number where
 * the shell shows numbers), and the arguments as formatted JSON, in full and with strings cut at
 * 200 characters.
 */
import {
  callerKind,
  type CardId,
  type ConfirmRequest,
  isPlainObject,
  type JsonValue,
} from "@/core";
import { fill, type ShellStrings } from "./strings";

const MAX_SHOWN = 200;

/** `value` with every string longer than 200 characters cut, for the default view. */
function truncateStrings(value: JsonValue): JsonValue {
  if (typeof value === "string") {
    return value.length > MAX_SHOWN ? `${value.slice(0, MAX_SHOWN)}…` : value;
  }
  if (Array.isArray(value)) return value.map(truncateStrings);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, truncateStrings(v)]));
}

/**
 * The readable sentence: caller, tool and target card (`card`, its number and title, or "" for
 * none); an open-link request names its URL instead.
 */
function sentence(strings: ShellStrings, request: ConfirmRequest, card: string): string {
  const who = strings.confirmCallers[callerKind(request.caller)];
  const url = isPlainObject(request.args) ? request.args["url"] : undefined;
  if (request.tool === "ui/open-link" && typeof url === "string") {
    return fill(strings.confirmOpenLink, { who, url });
  }
  const tool = request.title;
  return card
    ? fill(strings.confirmRunOn, { who, tool, card })
    : fill(strings.confirmRun, { who, tool });
}

/** What a confirmation shows. */
export interface ConfirmText {
  readonly title: string;
  readonly message: string;
  /** The arguments as formatted JSON. */
  readonly full: string;
  /** The same with strings cut at 200 characters; `full` when nothing was cut. */
  readonly short: string;
}

/** The wording of `request`; `showNumber` tells whether the shell shows a card's number. */
export function confirmText(
  strings: ShellStrings,
  request: ConfirmRequest,
  showNumber: (id: CardId) => boolean,
): ConfirmText {
  const card = request.card;
  const number = card && showNumber(card.id) ? card.number : "";
  const target = card ? [number, card.title].filter(Boolean).join(" ") : "";
  return {
    title: fill(strings.confirmTitle, { title: request.title }),
    message: sentence(strings, request, target),
    full: JSON.stringify(request.args, null, 2),
    short: JSON.stringify(truncateStrings(request.args), null, 2),
  };
}
