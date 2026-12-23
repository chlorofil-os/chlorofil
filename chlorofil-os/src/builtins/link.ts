/**
 * The built-in `link` type (spec 02-card-types §4, 04-facts-query §6, decision 220): a card that
 * points at another card by UUID, so a card can be reused without a second parent. Registered with
 * the other built-in types; an app booted with `builtInTypes: false` opts in by registering
 * `linkType` itself (and accepting `link` children where links may go). Core keeps a link live
 * (title, home path, copies, inbound links). Its framework-free views read everything about the
 * target from `ctx.link`, which core derives from the tree (title, type, home path, summary), so
 * they follow the target's renames, moves and deletes without reading another card's data;
 * worded by the shell's `strings` (spec 05-shell §1.2).
 */
import {
  cardAction,
  type CardTypeDef,
  type FullContext,
  getCardType,
  IDEMPOTENT,
  isLinkData,
  linkData,
  LINK_TYPE,
  LINK_TARGET_FACT,
  type LinkData,
  type LinkTarget,
  type ReadContext,
  type RecommendedAction,
  ROOT_ID,
  type Summary,
  type ThumbnailContext,
} from "@/core";
import { cn } from "@/lib/cn";
import { h, iconElement } from "@/shell-common/dom";
import { textButton } from "@/shell-common/dialog";
import { DEFAULT_SHELL_STRINGS, type ShellStrings } from "@/shell-common/strings";
import { registerWordedViews, type WordedViews } from "@/shell-common/wordedViews";
import { drawnView, oncePerStrings, statusPill } from "./drawn";
import { BUILTIN_ICONS } from "./icons";
import { INLINE_ICONS } from "./inlineIcons";

/**
 * A link's own summary, the one rollups and tools see: its target's summary is shown by its views
 * (`ctx.link`), not summed into its ancestors, which would count the target's facts twice. Its one
 * fact is the target as a `CardRef` (decision 295), so a parent's view can read the target
 * (`ctx.read`) without the link's data; containers sum only numbers, so it never rolls up.
 */
function linkSummary(data: LinkData): Summary {
  return {
    status: { label: "Link", tone: "info" },
    facts: { [LINK_TARGET_FACT]: { ref: data.target.ref } },
  };
}

type LinkOk = Extract<LinkTarget, { state: "ok" }>;

/**
 * Offered on the stage while the target is deleted (spec 04-facts-query §6: the full view offers
 * Delete), with the card menu's tool (spec 05-shell §4.6): into the trash when the workspace has
 * one (`trashId`), else deleted for good.
 */
function deleteLink(cardId: string, trashId: string | undefined): RecommendedAction {
  const name = trashId === undefined ? "workspace.card.delete" : "workspace.card.trash";
  return { label: "Delete link", icon: { name: "trash-2" }, tool: { name, args: { cardId } } };
}

/** The `Link2` badge every link view leads with. */
function linkBadge(strings: ShellStrings): HTMLElement {
  return h(
    "span",
    {
      class:
        "inline-flex shrink-0 items-center gap-1 self-start rounded-sm bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground",
    },
    iconElement(INLINE_ICONS.link2, undefined, 12),
    strings.linkBadge,
  );
}

/** The target's summary: status, text and up to 3 metrics (spec 02-card-types §3). */
function summaryLines(summary: Summary, lines: "clamp" | "full"): Node[] {
  const out: Node[] = [];
  if (summary.status) out.push(statusPill(summary.status.label, summary.status.tone));
  if (summary.text) {
    out.push(
      h(
        "p",
        {
          class: cn(
            "break-words text-sm text-card-foreground",
            lines === "clamp" && "line-clamp-3",
          ),
        },
        summary.text,
      ),
    );
  }
  if (summary.metrics?.length) {
    out.push(
      h(
        "p",
        { class: "truncate text-xs text-muted-foreground" },
        summary.metrics
          .slice(0, 3)
          .map((m) => `${m.label} ${String(m.value)}${m.unit ? ` ${m.unit}` : ""}`)
          .join(" · "),
      ),
    );
  }
  return out;
}

/**
 * The target's icon (the root's layout grid, its type's icon drawn by the shell, or the
 * unknown-type one), title and home path; `release` collects the shell-drawn icon.
 */
function targetHeading(
  ctx: ReadContext,
  link: LinkOk,
  large: boolean,
  release: (() => void)[],
): HTMLElement {
  const px = large ? 20 : 16;
  const slot = h("span", { class: "inline-flex shrink-0 text-muted-foreground" });
  if (link.card.meta.id === ROOT_ID) {
    slot.append(iconElement(BUILTIN_ICONS.layoutGrid, undefined, px));
  } else {
    const def = getCardType(link.card.meta.type);
    const drawn = ctx.mountIcon(slot, def ? def.icon : { name: "file-question" }, px);
    release.push(() => drawn.unmount());
  }
  return h(
    "div",
    { class: "flex min-w-0 flex-col gap-1" },
    h(
      "p",
      {
        class: cn(
          "flex min-w-0 items-center gap-2 font-medium text-foreground",
          large ? "text-base" : "text-sm",
        ),
      },
      slot,
      h("span", { class: "min-w-0 truncate", title: link.card.meta.title }, link.card.meta.title),
    ),
    h(
      "p",
      {
        "data-link-path": "",
        class: "line-clamp-2 break-words text-xs text-muted-foreground",
        title: link.homePath,
      },
      link.homePath,
    ),
  );
}

/**
 * Thumbnail (spec 04-facts-query §6): `Link2` badge, the target's type icon and title, its home
 * path as plain text and its summary; a target in a bin (`inBin`) shows "In trash" (in an archive
 * "Archived") in the `warning` tone and why, a deleted one (`missing`) "Target deleted" in the
 * `danger` tone, one without a grant (`noAccess`) "No access". Clipped, never scrolled (spec
 * 02-card-types §1).
 */
const linkThumbnail = (strings: ShellStrings) =>
  drawnView<ThumbnailContext>(
    (ctx) => JSON.stringify(ctx.link ?? null),
    (ctx) => {
      const { link } = ctx;
      const release: (() => void)[] = [];
      const el = h(
        "div",
        { class: "flex h-full min-h-0 flex-col gap-2 overflow-hidden" },
        linkBadge(strings),
      );
      if (link?.state === "ok") {
        el.append(
          targetHeading(ctx, link, false, release),
          ...summaryLines(link.card.summary, "clamp"),
        );
      } else if (link?.state === "inBin") {
        el.append(
          statusPill(link.archived ? strings.inArchive : strings.inTrash, "warning"),
          h("p", { class: "line-clamp-3 text-sm text-muted-foreground" }, strings.inTrashBody),
        );
      } else if (link?.state === "noAccess") {
        el.append(statusPill(strings.linkNoAccess, "neutral"));
      } else {
        el.append(statusPill(strings.linkBroken, "danger"));
      }
      return { el, unmount: () => release.forEach((off) => off()) };
    },
  );

/** "Open target": focuses `id` (core redirects a binned card's focus to its bin). */
function openTarget(ctx: FullContext, strings: ShellStrings, id: string): HTMLButtonElement {
  const button = textButton(strings.openTarget, "primary", {}, "self-start");
  button.addEventListener("click", () => {
    ctx.navigate(id);
  });
  return button;
}

/**
 * Full view (a link itself on the stage, e.g. from a deep link): the same, plus "Open target",
 * which focuses the target at its home location (spec 04-facts-query §6). A target in trash: "In
 * trash", and "Open target" lands on the trash with it highlighted (core redirects the focus). A
 * deleted target: "Target deleted"; the type's recommended action deletes the link. No grant: "No
 * access".
 */
const linkFull = (strings: ShellStrings) =>
  drawnView<FullContext<LinkData>>(
    (ctx) => JSON.stringify(ctx.link ?? null),
    (ctx) => {
      const { link } = ctx;
      const release: (() => void)[] = [];
      const el = h("div", { class: "flex max-w-prose flex-col gap-3" }, linkBadge(strings));
      if (link?.state === "ok") {
        el.append(
          targetHeading(ctx, link, true, release),
          ...summaryLines(link.card.summary, "full"),
          openTarget(ctx, strings, link.card.meta.id),
        );
      } else if (link?.state === "noAccess") {
        el.append(statusPill(strings.linkNoAccess, "neutral"));
      } else if (link?.state === "inBin") {
        el.append(
          statusPill(link.archived ? strings.inArchive : strings.inTrash, "warning"),
          h("p", { class: "text-sm text-muted-foreground" }, strings.inTrashBody),
          openTarget(ctx, strings, link.cardId),
        );
      } else {
        el.append(
          statusPill(strings.linkBroken, "danger"),
          h("p", { class: "text-sm text-muted-foreground" }, strings.linkBrokenBody),
        );
      }
      return { el, unmount: () => release.forEach((off) => off()) };
    },
  );

/** The link views worded by `strings`, made once per strings object (the host picks them). */
export const linkViews: WordedViews<LinkData> = oncePerStrings((strings) => ({
  thumbnail: linkThumbnail(strings),
  full: linkFull(strings),
}));

/**
 * Data `{ target: { ref } }` (a reference, decision 151); no children. Its title is its target's
 * while `autoTitle` (core, spec 02-card-types §6). `retarget` (spec 07-commands §5) points
 * it elsewhere; core stores a link card's target instead and refuses the link itself
 * (`linkToSelf`, spec 04-facts-query §6); whether the card exists is shown, not checked, as for a
 * target deleted later.
 */
export const linkType: CardTypeDef<LinkData> = {
  type: LINK_TYPE,
  label: "Link",
  icon: { name: "link-2" },
  defaultData: () => linkData(""),
  isValid: isLinkData,
  acceptsChildren: false,
  summarize: linkSummary,
  recommendedActions: (ctx) =>
    ctx.link?.state === "missing" ? [deleteLink(ctx.id, ctx.link.trashId)] : [],
  actions: {
    retarget: cardAction({
      title: "Retarget link",
      description: "Points a link card at another card (targetId).",
      inputSchema: {
        type: "object",
        properties: { targetId: { type: "string", minLength: 1, maxLength: 128 } },
        required: ["targetId"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      run: (data: LinkData, { targetId }) => ({
        data: targetId === data.target.ref ? data : linkData(targetId),
        result: { targetId },
      }),
    }),
  },
  views: linkViews(DEFAULT_SHELL_STRINGS),
};

registerWordedViews(linkType, linkViews);
