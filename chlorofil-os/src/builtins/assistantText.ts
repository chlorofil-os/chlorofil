/**
 * The assistant's text as DOM (spec 08-assistant §6): plain text with minimal Markdown,
 * framework-free (decision 220). No HTML is interpreted and no remote image is loaded.
 */
import { cn } from "@/lib/cn";
import { focusRing } from "@/shell-common/classes";
import { h } from "@/shell-common/dom";

/**
 * Inline Markdown the assistant card renders: code, links and images (as links), strong, emphasis,
 * URLs.
 */
const INLINE =
  /(`[^`\n]+`)|(!?\[[^\]\n]*\]\([^)\s]+\))|(\*\*[^*\n]+\*\*)|(\*[^*\s][^*\n]*\*|_[^_\s][^_\n]*_)|(https?:\/\/[^\s)<>]+)/g;

const LINK = /^(!?)\[([^\]]*)\]\(([^)\s]+)\)$/;

const BULLET = /^\s*[-*]\s+/;
const NUMBERED = /^\s*\d+[.)]\s+/;

/** The card a link names (spec 05-shell §2.5, `#/c/<id>`); undefined for any other URL. */
export function cardLinkId(url: string): string | undefined {
  const match = /^#\/c\/([^/?#\s]+)$/.exec(url);
  if (!match?.[1]) return undefined;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return undefined;
  }
}

/**
 * A link as text with its full URL (spec 08-assistant §6): a button that asks before it opens. An
 * image is shown the same way, never loaded. A card link shows its label only and opens the card.
 */
function linkText(label: string, url: string, onOpen: (url: string) => void): HTMLButtonElement {
  const card = cardLinkId(url);
  const text =
    card !== undefined && label ? label : label && label !== url ? `${label} (${url})` : url;
  const button = h(
    "button",
    {
      type: "button",
      class: cn("break-all rounded-sm text-left text-primary underline", focusRing),
    },
    text,
  );
  if (card !== undefined) button.dataset["assistantCardLink"] = card;
  button.addEventListener("click", () => onOpen(url));
  return button;
}

/** One line's inline Markdown as nodes; everything else stays plain text. */
function inline(text: string, onOpen: (url: string) => void): (Node | string)[] {
  const out: (Node | string)[] = [];
  let last = 0;
  for (const match of text.matchAll(INLINE)) {
    const at = match.index;
    if (at > last) out.push(text.slice(last, at));
    const [token] = match;
    const link = LINK.exec(token);
    if (match[1]) {
      out.push(
        h("code", { class: "rounded-sm bg-muted px-1 font-mono text-xs" }, token.slice(1, -1)),
      );
    } else if (link) {
      out.push(linkText(link[2] ?? "", link[3] ?? "", onOpen));
    } else if (match[3]) {
      out.push(h("strong", {}, token.slice(2, -2)));
    } else if (match[4]) {
      out.push(h("em", {}, token.slice(1, -1)));
    } else {
      out.push(linkText("", token, onOpen));
    }
    last = at + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/**
 * The assistant's text (spec 08-assistant §6): paragraphs, bullet and numbered lists, fenced code,
 * inline code, strong and emphasis. Links and images show their full URL (a card link its label)
 * and open only through `onOpen`.
 */
export function assistantText(text: string, onOpen: (url: string) => void): HTMLElement {
  const root = h("div", { class: "space-y-2" });
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; ) {
    const line = lines[i] ?? "";
    if (line.startsWith("```")) {
      const code: string[] = [];
      for (i++; i < lines.length && !(lines[i] ?? "").startsWith("```"); i++) {
        code.push(lines[i] ?? "");
      }
      i++;
      root.append(
        h(
          "pre",
          { class: "overflow-x-auto whitespace-pre rounded-sm bg-muted p-2 font-mono text-xs" },
          code.join("\n"),
        ),
      );
    } else if (BULLET.test(line) || NUMBERED.test(line)) {
      const marker = BULLET.test(line) ? BULLET : NUMBERED;
      const list = h(marker === BULLET ? "ul" : "ol", {
        class: cn("space-y-0.5 pl-5", marker === BULLET ? "list-disc" : "list-decimal"),
      });
      for (; i < lines.length && marker.test(lines[i] ?? ""); i++) {
        list.append(h("li", {}, ...inline((lines[i] ?? "").replace(marker, ""), onOpen)));
      }
      root.append(list);
    } else if (line.trim() === "") {
      i++;
    } else {
      const para: string[] = [];
      for (; i < lines.length; i++) {
        const next = lines[i] ?? "";
        if (
          next.trim() === "" ||
          next.startsWith("```") ||
          BULLET.test(next) ||
          NUMBERED.test(next)
        )
          break;
        para.push(next);
      }
      root.append(
        h("p", { class: "whitespace-pre-wrap break-words" }, ...inline(para.join("\n"), onOpen)),
      );
    }
  }
  return root;
}
