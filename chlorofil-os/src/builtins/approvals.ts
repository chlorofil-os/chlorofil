/**
 * The built-in `approvals` type (spec 02-card-types §4, decision 265): lists pre-approved
 * `<CallerKind>:<tool>` entries (Host policy, This session, Always) and lets the user revoke
 * session and persistent approvals. One singleton card under the root, opened by the workspace
 * menu's "Tool approvals" (`ui.approvals.open`); Plus and the query type picker never offer it.
 * Framework-free, on the `shortcuts.ts` pattern.
 */
import {
  APPROVALS_TYPE,
  type ApprovalsSwitch,
  type CardTypeDef,
  type CardView,
  type FullContext,
  isPlainObject,
  isRefusal,
  type ThumbnailContext,
  type ToolApprovalsList,
} from "@/core";
import { rowListItem, rowListText } from "@/shell-common/classes";
import { textButton } from "@/shell-common/dialog";
import { h } from "@/shell-common/dom";
import { DEFAULT_SHELL_STRINGS, type ShellStrings } from "@/shell-common/strings";
import { registerWordedViews, type WordedViews } from "@/shell-common/wordedViews";
import { drawnView, oncePerStrings } from "./drawn";

/** The tool approvals card's data: none; entries come from `ui.toolApprovals.list`. */
export type ApprovalsData = Readonly<Record<string, never>>;

/** Tile body: names the tool approvals card. */
const approvalsThumbnail = (strings: ShellStrings) =>
  drawnView<ThumbnailContext>(
    () => "",
    () => ({
      el: h(
        "div",
        { "data-approvals-tile": "", class: "flex h-full min-h-0 flex-col gap-2 overflow-hidden" },
        h("p", { class: "text-xs text-muted-foreground" }, strings.approvalsTitle),
      ),
    }),
  );

/** Renders one approval group (`policy`, `session`, or `always`) with optional Revoke buttons. */
function approvalSection(
  scope: "policy" | "session" | "always",
  heading: string,
  keys: readonly string[],
  strings: ShellStrings,
  onRevoke?: (key: string) => void,
): HTMLElement {
  const list = h("ul", { class: "flex flex-col gap-2" });
  if (keys.length === 0) {
    list.append(h("li", { class: "text-xs text-muted-foreground" }, strings.approvalsGroupEmpty));
  } else {
    for (const key of keys) {
      const btn = onRevoke
        ? textButton(strings.approvalsRevoke, "secondary", {
            "data-approval-revoke": key,
            "data-approval-scope": scope,
          })
        : null;
      if (btn && onRevoke) {
        btn.addEventListener("click", () => onRevoke(key));
      }
      list.append(
        h(
          "li",
          {
            "data-approval-key": key,
            "data-approval-scope": scope,
            class: `${rowListItem} items-center justify-between`,
          },
          h("span", { class: `${rowListText} font-mono text-xs` }, key),
          btn,
        ),
      );
    }
  }
  return h(
    "section",
    { "data-approvals-group": scope, class: "flex flex-col gap-2" },
    h("h3", { class: "text-sm font-semibold text-muted-foreground" }, heading),
    list,
  );
}

/**
 * Full view: calls `ui.toolApprovals.list` via `ctx.approvals` on mount, on `ctx` updates and
 * after revoking an entry; groups rows into Host policy, This session and Always.
 */
const approvalsFull = (strings: ShellStrings): CardView<FullContext<ApprovalsData>> => ({
  mount(container, first) {
    let ctx = first;
    const root = h("div", {
      "data-approvals-view": "",
      class: "flex max-w-prose flex-col gap-6 pb-6",
    });
    const render = () => {
      const access: ApprovalsSwitch | undefined = ctx.approvals;
      if (!access) {
        root.replaceChildren();
        return;
      }
      const listed = access.list();
      if (isRefusal(listed)) {
        root.replaceChildren(h("p", { class: "text-sm text-destructive" }, listed.reason));
        return;
      }
      const data: ToolApprovalsList = listed;
      const total = data.policy.length + data.session.length + data.always.length;
      if (total === 0) {
        root.replaceChildren(
          h(
            "p",
            { "data-approvals-empty": "", class: "text-sm text-muted-foreground" },
            strings.approvalsEmpty,
          ),
        );
        return;
      }
      root.replaceChildren(
        approvalSection("policy", strings.approvalsGroupPolicy, data.policy, strings),
        approvalSection("session", strings.approvalsGroupSession, data.session, strings, (key) => {
          if (access.revoke(key, "session") === true) render();
        }),
        approvalSection("always", strings.approvalsGroupAlways, data.always, strings, (key) => {
          if (access.revoke(key, "always") === true) render();
        }),
      );
    };
    render();
    container.append(root);
    return {
      update(next) {
        ctx = next;
        render();
      },
      unmount: () => root.remove(),
    };
  },
});

/** The tool approvals views worded by `strings`, made once per strings object. */
export const approvalsViews: WordedViews<ApprovalsData> = oncePerStrings((strings) => ({
  thumbnail: approvalsThumbnail(strings),
  full: approvalsFull(strings),
}));

/**
 * A singleton without children that stays where it is made (`canMoveOut` off) and is not copied.
 */
export const approvalsType: CardTypeDef<ApprovalsData> = {
  type: APPROVALS_TYPE,
  label: DEFAULT_SHELL_STRINGS.approvalsTitle,
  icon: { name: "shield-check" },
  defaultData: () => ({}),
  isValid: (data: unknown): data is ApprovalsData =>
    isPlainObject(data) && Object.keys(data).length === 0,
  acceptsChildren: false,
  singleton: true,
  defaultCapabilities: { canMoveOut: false, canCopy: false },
  suggestTitle: () => DEFAULT_SHELL_STRINGS.approvalsTitle,
  summarize: () => ({}),
  views: approvalsViews(DEFAULT_SHELL_STRINGS),
};

registerWordedViews(approvalsType, approvalsViews);
