/**
 * The skewed rows of `bench:core`, bundled and run by scripts/bench-core.mjs in its
 * own process: the `gen:workspace --profile skewed` shapes (scripts/bench/workspace-shapes.mjs: a
 * card with 2,000 children, a 300-level chain, 500 auto-titled links to one target, a 500-item
 * trash, a ~95,000-character note) on the showcase. Prints one JSON object like core-bench.mjs;
 * `facts.profile` is "skewed".
 */
import {
  contextBuilderFor,
  parseWorkspace,
  reducer,
  ROOT_ID,
  selectInboundLinks,
  selectPathEntries,
  selectTrashItems,
} from "@/core";
import { searchContent, searchTitles } from "@/core/search";
import {
  selectCardMeta,
  selectChildSummaries,
  selectHomePath,
  selectNode,
  selectPath,
} from "@/core/selectors";
import {
  bench,
  benchAsync,
  benchWith,
  bootStore,
  finish,
  freshRoot,
  nextTitle,
  nextUnique,
  nothing,
  options,
  registerTypes,
} from "./harness.mjs";
import { buildWorkspace } from "./workspace-shapes.mjs";

/** The meta stamp every benchmark action carries (decision 150). */
const STAMP = { at: "2026-10-14T00:00:00.000Z", by: "bench" };

const SHAPES = { profile: "skewed", seed: options.seed, wide: 2000, deep: 300, hot: 500 };
const NOW = Date.UTC(2026, 9, 10);

registerTypes();
const { root, ids } = buildWorkspace({ ...SHAPES, trashed: 500 }, NOW);
const ui = { focusId: ROOT_ID, expandedRows: [ROOT_ID], recent: [], pinned: [], theme: "dark" };
const json = JSON.stringify({ tree: root, ui });
const parsed = parseWorkspace(JSON.parse(json));
if (!parsed.ok) throw new Error(`skewed workspace is invalid: ${parsed.error}`);
const base = parsed.state;
const { store, registry } = bootStore(base);

const facts = {
  size: 0,
  profile: "skewed",
  cards: 0,
  links: 0,
  trashItems: selectNode(base.tree, ids.trash).children.length,
  maxDepth: 0,
  serialisedBytes: Buffer.byteLength(json),
  hotInbound: selectInboundLinks(base.tree, ids.hotTarget).length,
};
(function walk(node, depth) {
  facts.cards += 1;
  if (node.type === "link") facts.links += 1;
  facts.maxDepth = Math.max(facts.maxDepth, depth);
  for (const child of node.children) walk(child, depth + 1);
})(base.tree, 0);
facts.size = facts.cards;

const indexed = (state) => selectNode(state.tree, ROOT_ID);
const run = (action) => indexed(reducer(base, action));
const rename = (id) => ({ type: "rename", id, title: nextTitle(), stamp: STAMP });
const renamed = (id) => reducer(base, rename(id));
const at = () => new Date(NOW).toISOString();

benchWith(
  "skewed edits",
  "rename hot target (500 auto-titled links) + index",
  () => rename(ids.hotTarget),
  run,
);
benchWith(
  "skewed edits",
  "rename child of the 2,000-child card + index",
  () => rename(ids.wideChild),
  run,
);
benchWith(
  "skewed edits",
  "rename chain bottom (depth 301) + index",
  () => rename(ids.chainBottom),
  run,
);
benchWith(
  "skewed edits",
  "setData 95,000-character note + index",
  () => ({ type: "setData", id: ids.huge, data: { text: `${nextTitle()} ${"x".repeat(94_000)}` }, stamp: STAMP }),
  run,
);
benchWith(
  "skewed edits",
  "move chain bottom → root + index",
  () => ({ type: "move", id: ids.chainBottom, newParentId: ROOT_ID, index: 0, stamp: STAMP }),
  run,
);
benchWith(
  "skewed edits",
  "move child of the 2,000-child card to its end + index",
  () => ({ type: "move", id: ids.wideChild, newParentId: ids.wide, index: 5000, stamp: STAMP }),
  run,
);
benchWith(
  "skewed edits",
  "trash hot target + index",
  () => ({ type: "trash", id: ids.hotTarget, stamp: { at: at(), by: "bench" } }),
  run,
);
benchWith(
  "skewed edits",
  "restore trash item (500 items) + index",
  () => ({ type: "restore", id: ids.trashItem, stamp: STAMP }),
  run,
);
benchWith(
  "skewed edits",
  "copy chain (300 levels) → root + index",
  () => {
    const map = {};
    for (const node of selectPath(base.tree, ids.chainBottom).slice(1)) {
      map[node.id] = `copy-${nextUnique()}`;
    }
    return { type: "copy", id: ids.chainTop, newParentId: ROOT_ID, index: 0, ids: map, stamp: STAMP };
  },
  run,
);
await benchAsync(
  "skewed edits",
  "callTool workspace.card.rename hot target end-to-end (audited)",
  () => ({ cardId: ids.hotTarget, title: nextTitle() }),
  (args) => registry.callTool("workspace.card.rename", args, "ui"),
);
await benchAsync(
  "skewed edits",
  "move chain bottom + workspace.undo (tools)",
  () => ({ cardId: ids.chainBottom, newParentId: ROOT_ID, index: 0 }),
  async (args) => {
    const moved = await registry.callTool("workspace.card.move", args, "ui");
    const undone = await registry.callTool("workspace.undo", {}, "ui");
    if (moved.isError || undone.isError) throw new Error("move/undo failed in the benchmark");
  },
);

benchWith(
  "skewed trash",
  "trash items: after edit outside the trash (500 items)",
  () => {
    selectTrashItems(base.tree);
    return renamed(ids.wideChild);
  },
  (s) => selectTrashItems(s.tree),
);
benchWith(
  "skewed trash",
  "trash items: after a trash edit (500 items)",
  () => {
    selectTrashItems(base.tree);
    return reducer(base, { type: "trash", id: ids.wideChild, stamp: { at: at(), by: "bench" } });
  },
  (s) => selectTrashItems(s.tree),
);
benchWith(
  "skewed trash",
  "trash items: cold (new tree, 500 items)",
  () => freshRoot(base),
  (s) => selectTrashItems(s.tree),
);
{
  const host = { store, registry, mountChildGrid: nothing, mountChildIcons: nothing };
  benchWith(
    "skewed trash",
    "trash full ctx: after edit outside the trash (500 items)",
    () => renamed(ids.wideChild),
    (s) => contextBuilderFor(host, ids.trash, "full").build(s),
  );
}

benchWith(
  "skewed selectors",
  "child metas + summaries of the 2,000-child card: after edit under it",
  () => renamed(ids.wideChild),
  (s) => {
    selectChildSummaries(s.tree, ids.wide);
    for (const child of selectNode(s.tree, ids.wide).children) selectCardMeta(s.tree, child.id);
  },
);
benchWith(
  "skewed selectors",
  "path + breadcrumb entries + home path of chain bottom: after edit",
  () => renamed(ids.wideChild),
  (s) => {
    selectPath(s.tree, ids.chainBottom);
    selectPathEntries(s, ids.chainBottom);
    selectHomePath(s.tree, ids.chainBottom);
  },
);
benchWith(
  "skewed selectors",
  "inbound links of hot target: after edit",
  () => renamed(ids.wideChild),
  (s) => selectInboundLinks(s.tree, ids.hotTarget),
);

const live = () => store.getState();
bench("skewed search", 'searchContent "budget" (95,000-character note): warm', () =>
  searchContent(live().tree, "budget", []),
);
bench("skewed search", 'searchTitles "depth 2"', () => searchTitles(live().tree, "depth 2", []));

finish(facts);
