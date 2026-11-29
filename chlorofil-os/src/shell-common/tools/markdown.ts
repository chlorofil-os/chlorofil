/**
 * The Markdown export (spec 06-persistence-sync §3) behind `workspace.export.markdown`: the whole
 * workspace as one outline, trash and templates left out. Pure.
 */
import {
  type CardId,
  type CardNode,
  linkTargetId,
  liveChildren,
  resolveLink,
  selectInBin,
  TEMPLATES_TYPE,
  TRASH_TYPE,
} from "@/core";
import { describeText } from "@/core/registry";

/** Deepest heading level; deeper cards continue as nested list items. */
const MAX_HEADING = 6;

/** A heading's anchor as GitHub renders it: lower case, punctuation dropped, spaces as hyphens. */
function slug(title: string): string {
  return title
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

/** One line of text for a list item: line breaks folded to spaces. */
const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ").trim();

/** `[`, `]`, `\` and a leading `#` escaped, so a title stays plain text. */
const escape = (text: string) => text.replace(/([[\]\\])/g, "\\$1").replace(/^#/, "\\#");

/**
 * The workspace `tree` as Markdown: each card a heading at its depth (the root `#`; past depth 6,
 * nested list items), then its `describe(data)` text; a link card is a Markdown link to its
 * target's heading (plain text when the target is no heading or not exported). The trash, the
 * templates card and everything in them, and archived cards, are left out. Headings get
 * GitHub-style anchors, a repeated one `-1`, `-2`, ….
 */
export function workspaceMarkdown(tree: CardNode): string {
  const skipped = (node: CardNode) => node.type === TRASH_TYPE || node.type === TEMPLATES_TYPE;
  const anchors = new Map<CardId, string>();
  const used = new Map<string, number>();
  const collect = (node: CardNode, depth: number) => {
    if (skipped(node)) return;
    if (depth <= MAX_HEADING) {
      const base = slug(node.title);
      const n = used.get(base) ?? 0;
      used.set(base, n + 1);
      anchors.set(node.id, n === 0 ? base : `${base}-${n}`);
    }
    for (const child of liveChildren(node)) collect(child, depth + 1);
  };
  collect(tree, 1);

  let out = "";
  let inList = false;
  const add = (text: string, list: boolean) => {
    out += out ? (list && inList ? "\n" : "\n\n") : "";
    out += text;
    inList = list;
  };
  const write = (node: CardNode, depth: number) => {
    if (skipped(node)) return;
    const isLink = linkTargetId(node) !== undefined;
    const target = isLink ? resolveLink(tree, node.id) : undefined;
    const anchor = target && !selectInBin(tree, target.id) ? anchors.get(target.id) : undefined;
    const title = escape(node.title);
    const label = anchor === undefined ? title : `[${title}](#${anchor})`;
    const text = isLink ? "" : describeText(node).trim();
    if (depth <= MAX_HEADING) {
      add(`${"#".repeat(depth)} ${label}`, false);
      if (text) add(text, false);
    } else {
      const indent = "  ".repeat(depth - MAX_HEADING - 1);
      add(`${indent}- ${label}${text ? `: ${oneLine(text)}` : ""}`, true);
    }
    for (const child of liveChildren(node)) write(child, depth + 1);
  };
  write(tree, 1);

  return `${out}\n`;
}
