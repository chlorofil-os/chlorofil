/** The workspaces the suites seed: cards, the root, and the stored JSON (`V3_KEY`). */

/** Card `id`; `extra` replaces any field. */
export const cardNode = (id, title, children = [], extra = {}) => ({
  id,
  title,
  type: "container",
  data: {},
  autoTitle: false,
  capabilities: {},
  children,
  ...extra,
});

/** Card builders that count their ids up from `<prefix>-000000000001`. */
export function cards(prefix = "00000000-0000-4000-8000") {
  let n = 0;
  const uid = () => `${prefix}-${(++n).toString(16).padStart(12, "0")}`;
  const card = (title, children, extra) => cardNode(uid(), title, children, extra);
  const typed = (title, type, data = {}, children = [], extra = {}) =>
    card(title, children, { type, data, ...extra });
  const note = (title, text = "") => typed(title, "note", { text });
  const link = (title, targetId, autoTitle = false) =>
    card(title, [], { type: "link", data: { target: { ref: targetId } }, autoTitle });
  return { uid, card, typed, note, link };
}

/** The root card "Workspace" holding `children`. */
export const rootNode = (children = [], extra = {}) =>
  cardNode("root", "Workspace", children, {
    capabilities: { canDelete: false, canResize: false, canMove: false },
    ...extra,
  });

/** A workspace of `children` with the root on the stage, dark; `ui` replaces any `ui` field. */
export const workspaceOf = (children, ui = {}) => ({
  tree: rootNode(children),
  ui: {
    focusId: "root",
    expandedRows: ["root"],
    recent: [],
    pinned: [],
    theme: "dark",
    ...ui,
  },
});

/** `workspaceOf` as stored JSON. */
export const seedOf = (children, ui) => JSON.stringify(workspaceOf(children, ui));
