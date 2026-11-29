/**
 * First-party card types (spec 02-card-types §4). `registerBuiltInCardTypes` registers them on the
 * first call and returns the function that releases that call; they are removed when the last
 * caller releases (two mounts on one page share one registration). Every definition is exported for
 * apps that boot with `builtInTypes: false` and register some themselves: `containerType` (the
 * default root type), `noteType`, `linkType` for link cards, `trashType` for a trash,
 * `templatesType` for templates, `appType` for iframe app cards (spec 02-card-types §5),
 * `assistantType` for assistant cards (spec 08-assistant §1), `queryType` for query views (spec
 * 04-facts-query §3), `fileType` for files (decision 164), `activityType` for the activity card
 * (decision 187), `shortcutsType` for the keyboard shortcuts card (decision 204), `debugType` for
 * the debug card (decision 216), `dockType` for the dock slots' cards (decision 246), `a2uiType`
 * for declarative UI cards (spec 08-assistant §4, registered only through `registerA2uiType`, which
 * the React mount calls with flag `assistant.a2ui`); `NOTE_TYPE`, `QUERY_TYPE` and `FILE_TYPE` name
 * their types, and `ASSISTANT_TYPE`, `ACTIVITY_TYPE`, `SHORTCUTS_TYPE` and `DEBUG_TYPE` are
 * re-exported from core (which also exports `DEFAULT_CARD_TYPE`, `LINK_TYPE`, `TRASH_TYPE` and
 * `TEMPLATES_TYPE`). Every definition is a framework-free built-in of src/builtins (decision 220);
 * most word their own views, and the app, assistant and a2ui views are worded here
 * (`registerWordedViews`, keyed by their `views`, so a spread copy such as `{ ...trashType, label:
 * "Bin" }` does too and an app's own `note` type does not).
 */
import { registerCardType } from "@/core";
import { registerWordedViews } from "@/shell-common/wordedViews";
import { a2uiType, a2uiViews } from "./a2ui";
import { dockType, dockViews } from "./dock";
import { activityType } from "./activity";
import { appType, appViews } from "./app";
import { approvalsType } from "./approvals";
import { assistantType, assistantViews } from "./assistant";
import { containerType, noteType } from "./types";
import { debugType } from "./debug";
import { fileType } from "./file";
import { linkType } from "./link";
import { queryType } from "./query";
import { shortcutsType } from "./shortcuts";
import { templatesType } from "./templates";
import { trashType } from "./trash";

export {
  a2uiType,
  activityType,
  appType,
  approvalsType,
  assistantType,
  containerType,
  debugType,
  dockType,
  fileType,
  linkType,
  noteType,
  queryType,
  shortcutsType,
  templatesType,
  trashType,
};
export { A2UI_TYPE } from "@/core/a2ui";
export { ACTIVITY_TYPE, APPROVALS_TYPE, ASSISTANT_TYPE, DEBUG_TYPE, SHORTCUTS_TYPE } from "@/core";
export { FILE_TYPE } from "./fileData";
export { NOTE_TYPE } from "@/shell-common/noteData";
export { QUERY_TYPE } from "./queryData";

registerWordedViews(appType, appViews);
registerWordedViews(assistantType, assistantViews);
registerWordedViews(a2uiType, a2uiViews);
registerWordedViews(dockType, dockViews);

let users = 0;
let unregister: (() => void) | undefined;

function registerAll(): () => void {
  const offs = [
    registerCardType(containerType),
    registerCardType(noteType),
    registerCardType(linkType),
    registerCardType(trashType),
    registerCardType(templatesType),
    registerCardType(appType),
    registerCardType(assistantType),
    registerCardType(queryType),
    registerCardType(fileType),
    registerCardType(activityType),
    registerCardType(shortcutsType),
    registerCardType(approvalsType),
    registerCardType(debugType),
    registerCardType(dockType),
  ];
  return () => {
    for (const off of offs) off();
  };
}

export function registerBuiltInCardTypes(): () => void {
  if (users === 0) unregister = registerAll();
  users += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    users -= 1;
    if (users > 0) return;
    unregister?.();
    unregister = undefined;
  };
}

let a2uiUsers = 0;
let unregisterA2ui: (() => void) | undefined;

/**
 * Registers `a2uiType` (flag `assistant.a2ui`) on the first call and returns the
 * function that releases that call; removed when the last caller releases, as
 * `registerBuiltInCardTypes`.
 */
export function registerA2uiType(): () => void {
  if (a2uiUsers === 0) unregisterA2ui = registerCardType(a2uiType);
  a2uiUsers += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    a2uiUsers -= 1;
    if (a2uiUsers > 0) return;
    unregisterA2ui?.();
    unregisterA2ui = undefined;
  };
}
