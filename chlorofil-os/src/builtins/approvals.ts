/**
 * The built-in `approvals` type (spec 02-card-types §4, decision 265, 273): lists pre-approved
 * `<CallerKind>:<tool>` entries (Host policy, This session, Always) and lets the user revoke
 * session and persistent approvals, then shows the permission table (spec 07-commands §4.3): every
 * tool by group, what each non-`ui` caller may do with it, and grant buttons. One singleton card under the root, opened by the workspace
 * menu's "Tool approvals" (`ui.approvals.open`); Plus and the query type picker never offer it.
 * Framework-free, on the `shortcuts.ts` pattern.
 */
import {
  AGENT_CALLERS,
  type AgentCaller,
  APPROVALS_TYPE,
  type ApprovalsSwitch,
  type CardTypeDef,
  type CardView,
  type FullContext,
  isPlainObject,
  isRefusal,
  type ThumbnailContext,
  type ToolApprovalsList,
  type ToolPermissionCell,
  type ToolPermissionRow,
} from "@/core";
import { rowListItem, rowListText } from "@/shell-common/classes";
import { textButton } from "@/shell-common/dialog";
import { h } from "@/shell-common/dom";
import { DEFAULT_SHELL_STRINGS, type ShellStrings, typeNameOf } from "@/shell-common/strings";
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

/** What the permission table shows: one caller or all four, and whether read-only rows hide. */
interface PermissionFilter {
  readonly caller: AgentCaller | "all";
  readonly changesOnly: boolean;
}

/** Cell text colour by state: allowed green, stored approvals blue, the rest plain. */
const STATE_CLASS: Readonly<Record<ToolPermissionCell["state"], string>> = {
  hidden: "text-muted-foreground",
  runs: "text-emerald-700 dark:text-emerald-400",
  asks: "text-foreground",
  asksSometimes: "text-foreground",
  asksEveryTime: "text-foreground",
  policy: "text-sky-700 dark:text-sky-400",
  session: "text-sky-700 dark:text-sky-400",
  always: "text-sky-700 dark:text-sky-400",
};

/** A group's heading: a named group, or a card type's own actions under its type name. */
function groupHeading(strings: ShellStrings, group: string): string {
  if (group.startsWith("type:")) return typeNameOf(strings, group.slice("type:".length));
  const named = strings.permissionsGroups as Readonly<Record<string, string>>;
  return named[group] ?? strings.permissionsGroups.other;
}

/** `permissionsSummary` for one caller: its visible tools and those that ask. */
function callerSummary(
  strings: ShellStrings,
  rows: readonly ToolPermissionRow[],
  caller: AgentCaller,
): string {
  const cells = rows.map((r) => r.cells[caller]).filter((c) => c.state !== "hidden");
  const asked = cells.filter((c) => c.state.startsWith("asks")).length;
  const template = asked === 0 ? strings.permissionsSummaryNone : strings.permissionsSummary;
  return template.replace("{total}", String(cells.length)).replace("{asked}", String(asked));
}

/** One cell: the state with its hint, and grant or ask-again buttons where the user can store one. */
function permissionCell(
  strings: ShellStrings,
  row: ToolPermissionRow,
  caller: AgentCaller,
  onSet: (key: string, scope: "session" | "always", allowed: boolean) => void,
): HTMLElement {
  const cell = row.cells[caller];
  const buttons = h("div", { class: "flex flex-wrap gap-1" });
  const add = (label: string, scope: "session" | "always", allowed: boolean) => {
    const key = cell.key;
    if (key === undefined) return;
    const btn = textButton(label, "secondary", {
      "data-permission-action": `${allowed ? "grant" : "revoke"}-${scope}`,
    });
    btn.addEventListener("click", () => onSet(key, scope, allowed));
    buttons.append(btn);
  };
  if (cell.state === "asks") {
    add(strings.permissionsAllowSession, "session", true);
    add(strings.permissionsAllowAlways, "always", true);
  } else if (cell.state === "session" || cell.state === "always") {
    add(strings.permissionsAskAgain, cell.state, false);
  }
  return h(
    "td",
    {
      "data-permission-cell": `${caller}:${row.tool}`,
      "data-permission-state": cell.state,
      class: "px-3 py-2 align-top",
    },
    h(
      "div",
      { class: "flex flex-col items-start gap-1.5" },
      h(
        "span",
        {
          class: `text-sm ${STATE_CLASS[cell.state]}`,
          title: strings.permissionsStateHints[cell.state],
        },
        strings.permissionsStates[cell.state],
      ),
      buttons.childElementCount > 0 ? buttons : null,
    ),
  );
}

/**
 * The permission table (spec 07-commands §4.3, decision 273): rows from `ui.toolPermissions.list`
 * in their groups, label first with the tool name under it, one column per shown caller.
 */
function permissionTable(
  strings: ShellStrings,
  rows: readonly ToolPermissionRow[],
  filter: PermissionFilter,
  onSet: (key: string, scope: "session" | "always", allowed: boolean) => void,
): HTMLElement {
  const callers: readonly AgentCaller[] = filter.caller === "all" ? AGENT_CALLERS : [filter.caller];
  const shown = rows.filter(
    (r) =>
      (!filter.changesOnly || r.kind !== "read") &&
      callers.some((c) => r.cells[c].state !== "hidden"),
  );
  const head = h(
    "thead",
    { class: "bg-muted/50 text-xs text-muted-foreground" },
    h(
      "tr",
      {},
      h("th", { class: "px-3 py-2 font-medium" }, strings.permissionsAction),
      h("th", { class: "px-3 py-2 font-medium" }, strings.permissionsEffect),
      ...callers.map((c) =>
        h(
          "th",
          { class: "px-3 py-2 font-medium", title: strings.permissionsCallerHints[c] },
          strings.permissionsCallers[c],
        ),
      ),
    ),
  );
  const bodies: HTMLElement[] = [];
  let group: string | undefined;
  let body: HTMLElement | undefined;
  for (const row of shown) {
    if (row.group !== group || !body) {
      group = row.group;
      const count = shown.filter((r) => r.group === row.group).length;
      body = h(
        "tbody",
        { "data-permission-group": group },
        h(
          "tr",
          { class: "border-t bg-muted/30" },
          h(
            "th",
            {
              colspan: String(2 + callers.length),
              scope: "rowgroup",
              class: "px-3 py-2 text-sm font-semibold",
            },
            groupHeading(strings, group),
            h("span", { class: "ml-2 text-xs font-normal text-muted-foreground" }, String(count)),
          ),
        ),
      );
      bodies.push(body);
    }
    body.append(
      h(
        "tr",
        { "data-permission-row": row.tool, class: "border-t" },
        h(
          "td",
          { class: "px-3 py-2 pl-5 align-top" },
          h("div", { class: "text-sm" }, row.title),
          h("div", { class: "font-mono text-[11px] text-muted-foreground" }, row.tool),
        ),
        h(
          "td",
          { class: "px-3 py-2 align-top text-sm text-muted-foreground" },
          strings.permissionsKinds[row.kind],
        ),
        ...callers.map((c) => permissionCell(strings, row, c, onSet)),
      ),
    );
  }
  return h(
    "div",
    { class: "overflow-x-auto rounded-lg border" },
    h(
      "table",
      { "data-permissions-table": "", class: "w-full text-left text-sm" },
      head,
      ...bodies,
    ),
  );
}

/** The table's heading, intro, caller filter and the shown caller's summary. */
function permissionControls(
  strings: ShellStrings,
  rows: readonly ToolPermissionRow[],
  filter: PermissionFilter,
  onFilter: (next: PermissionFilter) => void,
): HTMLElement {
  const select = h("select", {
    "data-permissions-caller": "",
    class: "rounded-md border bg-background px-2 py-1 text-sm",
  });
  for (const value of ["all", ...AGENT_CALLERS] as const) {
    const label = value === "all" ? strings.permissionsEveryone : strings.permissionsCallers[value];
    select.append(h("option", { value }, label));
  }
  select.value = filter.caller;
  select.addEventListener("change", () =>
    onFilter({ ...filter, caller: select.value as PermissionFilter["caller"] }),
  );
  const check = h("input", { type: "checkbox", "data-permissions-changes": "" });
  check.checked = filter.changesOnly;
  check.addEventListener("change", () => onFilter({ ...filter, changesOnly: check.checked }));
  const summary =
    filter.caller === "all"
      ? null
      : h(
          "p",
          { "data-permissions-summary": "", class: "text-sm" },
          h("span", { class: "font-medium" }, strings.permissionsCallers[filter.caller]),
          h(
            "span",
            { class: "text-muted-foreground" },
            ` — ${strings.permissionsCallerHints[filter.caller]}. `,
          ),
          callerSummary(strings, rows, filter.caller),
        );
  return h(
    "div",
    { class: "flex flex-col gap-3" },
    h("h3", { class: "text-sm font-semibold" }, strings.permissionsHeading),
    h("p", { class: "max-w-prose text-sm text-muted-foreground" }, strings.permissionsIntro),
    h(
      "div",
      { class: "flex flex-wrap items-center gap-4 text-sm" },
      h(
        "label",
        { class: "flex items-center gap-2" },
        h("span", {}, strings.permissionsShow),
        select,
      ),
      h(
        "label",
        { class: "flex items-center gap-2" },
        check,
        h("span", {}, strings.permissionsChangesOnly),
      ),
    ),
    summary,
  );
}

/**
 * Full view: calls `ui.toolApprovals.list` and `ui.toolPermissions.list` via `ctx.approvals` on
 * mount, on `ctx` updates and after a grant or revoke; groups approvals into Host policy, This
 * session and Always, then the permission table with its view-local caller filter.
 */
const approvalsFull = (strings: ShellStrings): CardView<FullContext<ApprovalsData>> => ({
  mount(container, first) {
    let ctx = first;
    let filter: PermissionFilter = { caller: "external", changesOnly: false };
    const root = h("div", {
      "data-approvals-view": "",
      class: "flex flex-col gap-8 pb-6",
    });
    const approvalsPart = (access: ApprovalsSwitch): HTMLElement => {
      const listed = access.list();
      if (isRefusal(listed)) {
        return h("p", { class: "text-sm text-destructive" }, listed.reason);
      }
      const data: ToolApprovalsList = listed;
      const total = data.policy.length + data.session.length + data.always.length;
      if (total === 0) {
        return h(
          "p",
          { "data-approvals-empty": "", class: "text-sm text-muted-foreground" },
          strings.approvalsEmpty,
        );
      }
      return h(
        "div",
        { class: "flex max-w-prose flex-col gap-6" },
        approvalSection("policy", strings.approvalsGroupPolicy, data.policy, strings),
        approvalSection("session", strings.approvalsGroupSession, data.session, strings, (key) => {
          if (access.revoke(key, "session") === true) render();
        }),
        approvalSection("always", strings.approvalsGroupAlways, data.always, strings, (key) => {
          if (access.revoke(key, "always") === true) render();
        }),
      );
    };
    const permissionsPart = (access: ApprovalsSwitch): HTMLElement | null => {
      const rows = access.permissions();
      if (isRefusal(rows)) return null;
      const onSet = (key: string, scope: "session" | "always", allowed: boolean) => {
        const done = allowed ? access.grant(key, scope) : access.revoke(key, scope);
        if (done === true) render();
      };
      return h(
        "section",
        { "data-permissions-view": "", class: "flex flex-col gap-4" },
        permissionControls(strings, rows, filter, (next) => {
          filter = next;
          render();
        }),
        permissionTable(strings, rows, filter, onSet),
      );
    };
    const render = () => {
      const access: ApprovalsSwitch | undefined = ctx.approvals;
      if (!access) {
        root.replaceChildren();
        return;
      }
      root.replaceChildren(approvalsPart(access), permissionsPart(access) ?? "");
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
