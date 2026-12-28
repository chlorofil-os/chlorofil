/**
 * First-party card types (spec 02-card-types §4). Every definition is exported for apps that boot
 * with `builtInTypes: false` and register some themselves. The app, assistant, a2ui and dock views
 * are worded here; the other types word their own.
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

/** `register`, run on the first call; what it returns runs once every caller has released. */
function shared(register: () => () => void): () => () => void {
  let users = 0;
  let unregister: (() => void) | undefined;
  return () => {
    if (users === 0) unregister = register();
    users += 1;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      users -= 1;
      if (users === 0) unregister?.();
    };
  };
}

/** Registers the built-in types for as long as a caller holds them (two mounts share them). */
export const registerBuiltInCardTypes = shared(() => {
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
});

/** Registers `a2uiType` (flag `assistant.a2ui`), as `registerBuiltInCardTypes`. */
export const registerA2uiType = shared(() => registerCardType(a2uiType));
