/**
 * Headless benchmark of the framework-free core, bundled and run by scripts/bench-core.mjs, one
 * process per workspace size. Registers the real built-in card types (container, note, link,
 * trash; their React views stubbed by the bundler), the `workspace.*`, headless `ui.*` and
 * `card.<type>.*` tools, builds a seeded workspace of `size` cards and prints
 * one JSON object: every measurement (median, p95 in ms), facts about the workspace and the heap.
 * Argument: a JSON object `{ size, iterations, warmup, only, seed }` (scripts/bench/harness.mjs).
 */
import {
  contextBuilderFor,
  createAuditLog,
  createStore,
  paletteCommands,
  parseWorkspace,
  reducer,
  ROOT_ID,
  selectInboundLinks,
  selectPathEntries,
  selectTrashItems,
  selectVisibleTreeRows,
  validate,
} from "@/core";
import { snapshotsOf } from "@/core/audit";
import { summarizeCard } from "@/core/registry";
import { searchContent, searchTitles } from "@/core/search";
import {
  selectCardMeta,
  selectChildSummaries,
  selectHomePath,
  selectNode,
  selectPath,
  selectSummary,
} from "@/core/selectors";
import { updateNode } from "@/core/tree";
import {
  bench,
  benchAsync,
  benchWith,
  bootStore,
  derive,
  finish,
  freshRoot,
  heapMb,
  nextTitle,
  nextUnique,
  nothing,
  options,
  record,
  registerTypes,
  wanted,
} from "./harness.mjs";
import { buildUniform, UNIFORM_WORDS as WORDS } from "./workspace-shapes.mjs";

/** The meta stamp every benchmark action carries (decision 150). */
const STAMP = { at: "2026-10-14T00:00:00.000Z", by: "bench" };

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true };

const ITEMS_SCHEMA = {
  type: "object",
  properties: {
    cardId: { type: "string", minLength: 1, maxLength: 128 },
    text: { type: "string", maxLength: 8000 },
    items: {
      type: "array",
      maxItems: 200,
      items: {
        type: "object",
        properties: {
          id: { type: "string", minLength: 1, maxLength: 128 },
          title: { type: "string", maxLength: 200 },
          done: { type: "boolean" },
          rank: { type: "integer", minimum: 0 },
        },
        required: ["id", "title"],
        additionalProperties: false,
      },
    },
  },
  required: ["cardId"],
  additionalProperties: false,
};

/** Registers the two no-op tools the registry-overhead rows call. */
function registerBenchTools(registry) {
  registry.register({
    name: "bench.noop",
    title: "No-op",
    description: "Benchmark tool: validates its arguments and returns null.",
    inputSchema: {
      type: "object",
      properties: { cardId: { type: "string", minLength: 1, maxLength: 128 } },
      required: ["cardId"],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
    exposedTo: ["ui"],
    sync: true,
    handler: () => null,
  });
  registry.register({
    name: "bench.noop4k",
    title: "No-op 4KB",
    description: "Benchmark tool: validates a ~4KB argument and returns null.",
    inputSchema: ITEMS_SCHEMA,
    annotations: READ_ONLY,
    exposedTo: ["ui"],
    sync: true,
    handler: () => null,
  });
}

/** A ~4KB argument object for `ITEMS_SCHEMA`. */
function args4k(cardId) {
  const items = Array.from({ length: 40 }, (_, i) => ({
    id: `item-${i}-${"x".repeat(20)}`,
    title: `Task ${i} ${WORDS[i % WORDS.length]} ${WORDS[(i * 7) % WORDS.length]}`,
    done: i % 3 === 0,
    rank: i,
  }));
  return { cardId, text: "y".repeat(800), items };
}

const renamed = (state, id) => reducer(state, { type: "rename", id, title: nextTitle(), stamp: STAMP });

registerTypes();

const heapStart = heapMb();
const genStart = performance.now();
const { payload, ids } = buildUniform(options.size, options.seed);
const generateMs = performance.now() - genStart;
const json = JSON.stringify(payload);
const parsed = parseWorkspace(JSON.parse(json));
if (!parsed.ok) throw new Error(`generated workspace is invalid: ${parsed.error}`);
const base = parsed.state;
const heapTree = heapMb();

const { store, audit, registry } = bootStore(base);
registerBenchTools(registry);
const allExpanded = [ROOT_ID, ...ids.allContainers];
selectSummary(base.tree, ROOT_ID);
selectVisibleTreeRows(base.tree, base.ui.expandedRows);
const heapWarm = heapMb();

const facts = {
  size: options.size,
  cards: 0,
  links: 0,
  trashItems: selectNode(base.tree, ids.trash).children.length,
  maxDepth: 0,
  deepLeafDepth: ids.deepDepth,
  serialisedBytes: Buffer.byteLength(json),
  generateMs,
  tools: registry.listTools("ui").length,
  rowsExpandedAll: selectVisibleTreeRows(base.tree, allExpanded).length,
  deepLeafInboundLinks: selectInboundLinks(base.tree, ids.deepLeaf).length,
};
(function walk(node, depth) {
  facts.cards += 1;
  if (node.type === "link") facts.links += 1;
  facts.maxDepth = Math.max(facts.maxDepth, depth);
  for (const child of node.children) walk(child, depth + 1);
})(base.tree, 0);

bench("load", "JSON.stringify(state)", () => JSON.stringify({ tree: base.tree, ui: base.ui }));
bench("load", "JSON.parse(payload)", () => JSON.parse(json));
benchWith(
  "load",
  "parseWorkspace(payload)",
  () => JSON.parse(json),
  (raw) => parseWorkspace(raw),
);
benchWith(
  "load",
  "load pipeline (parse, validate, index, rollups, rows, zoom ctx)",
  () => undefined,
  () => {
    const result = parseWorkspace(JSON.parse(json));
    const state = result.state;
    const loaded = createStore(reducer, state);
    selectSummary(state.tree, ROOT_ID);
    selectVisibleTreeRows(state.tree, state.ui.expandedRows);
    zoomContexts(loaded, state);
  },
);

benchWith(
  "reducer",
  "addChild (note under focus)",
  () => ({ type: "addChild", id: `bench-${nextUnique()}`, parentId: ids.focus, cardType: "note", stamp: STAMP }),
  (action) => reducer(base, action),
);
benchWith(
  "reducer",
  "rename (deep leaf)",
  () => ({ type: "rename", id: ids.deepLeaf, title: nextTitle(), stamp: STAMP }),
  (action) => reducer(base, action),
);
benchWith(
  "reducer",
  "rename (note an auto-titled link points at)",
  () => ({ type: "rename", id: ids.linkedNote, title: nextTitle(), stamp: STAMP }),
  (action) => selectNode(reducer(base, action).tree, ROOT_ID),
);
benchWith(
  "reducer",
  "setData (note under focus)",
  () => ({ type: "setData", id: ids.focusNote, data: { text: nextTitle() }, stamp: STAMP }),
  (action) => reducer(base, action),
);
benchWith(
  "reducer",
  "move (Bundle subtree → Archive)",
  () => ({ type: "move", id: ids.bundle, newParentId: ids.archive, index: 0, stamp: STAMP }),
  (action) => reducer(base, action),
);
benchWith(
  "reducer",
  "copy (Bundle subtree → Archive)",
  () => {
    const map = {};
    for (const id of subtree(base.tree, ids.bundle)) map[id] = `copy-${nextUnique()}`;
    return { type: "copy", id: ids.bundle, newParentId: ids.archive, index: 0, ids: map, stamp: STAMP };
  },
  (action) => reducer(base, action),
);
benchWith(
  "reducer",
  "trash (Bundle subtree)",
  () => ({ type: "trash", id: ids.bundle, stamp: { at: new Date().toISOString(), by: "bench" } }),
  (action) => reducer(base, action),
);
benchWith(
  "reducer",
  "restore (trash item)",
  () => ({ type: "restore", id: ids.trashItem, stamp: STAMP }),
  (action) => reducer(base, action),
);
benchWith(
  "reducer",
  "delete (trash item, for good)",
  () => ({ type: "delete", id: ids.trashItem }),
  (action) => reducer(base, action),
);
benchWith(
  "reducer",
  "rename part: updateNode path copy only",
  () => nextTitle(),
  (title) => updateNode(base.tree, ids.deepLeaf, (n) => ({ ...n, title })),
);
benchWith(
  "reducer",
  "rename part: tree index rebuild (new root object)",
  () => freshRoot(base),
  (state) => selectNode(state.tree, ROOT_ID),
);

/** `id` and its descendants' ids. */
function subtree(tree, id) {
  const out = [];
  const walk = (node) => {
    out.push(node.id);
    node.children.forEach(walk);
  };
  walk(selectNode(tree, id));
  return out;
}

for (const subscribers of [0, 100, 1000]) {
  const fanStore = createStore(reducer, base);
  const watched = [...ids.focusChildren, ...ids.allContainers];
  for (let i = 0; i < subscribers; i++) {
    const id = watched[i % watched.length];
    let last = selectCardMeta(base.tree, id);
    fanStore.subscribe((state) => {
      const next = selectCardMeta(state.tree, id);
      if (next !== last) last = next;
    });
  }
  let dark = true;
  bench("store", `dispatch setTheme, ${subscribers} subscribers`, () => {
    dark = !dark;
    fanStore.dispatch({ type: "setTheme", theme: dark ? "dark" : "light" });
  });
  if (subscribers === 1000) {
    benchWith(
      "store",
      "dispatch rename, 1000 subscribers (index rebuild + fan-out)",
      () => ({ type: "rename", id: ids.deepLeaf, title: nextTitle(), stamp: STAMP }),
      (action) => fanStore.dispatch(action),
    );
  }
}

const coldLoad = () => {
  const state = parseWorkspace(JSON.parse(json)).state;
  selectNode(state.tree, ROOT_ID);
  return state;
};
const afterEdit = (id = ids.otherLeaf) => renamed(base, id);

benchWith(
  "selectors",
  "tree index: first lookup on a new tree",
  () => freshRoot(base),
  (s) => selectNode(s.tree, ids.deepLeaf),
);
bench("selectors", "tree index: cached lookup", () => selectNode(base.tree, ids.deepLeaf));
const pathOf = (s) => {
  selectPath(s.tree, ids.deepLeaf);
  selectPathEntries(s, ids.deepLeaf);
  selectHomePath(s.tree, ids.deepLeaf);
};
benchWith("selectors", "path + breadcrumb entries + home path: after edit", afterEdit, pathOf);
bench("selectors", "path + breadcrumb entries + home path: cached", () => pathOf(base));
const rollups = (s) => {
  selectSummary(s.tree, ids.focus);
  selectSummary(s.tree, ROOT_ID);
};
benchWith("selectors", "rollups focus + root: cold load", coldLoad, rollups);
benchWith(
  "selectors",
  "rollups focus + root: after edit under focus",
  () => afterEdit(ids.focusLeaf),
  rollups,
);
bench("selectors", "rollups focus + root: cached", () => rollups(base));
benchWith("selectors", "panel rows (focus path expanded): after edit", afterEdit, (s) =>
  selectVisibleTreeRows(s.tree, s.ui.expandedRows),
);
benchWith("selectors", "panel rows (all expanded): after edit", afterEdit, (s) =>
  selectVisibleTreeRows(s.tree, allExpanded),
);
bench("selectors", "panel rows (all expanded): cached", () =>
  selectVisibleTreeRows(base.tree, allExpanded),
);
const inbound = (s) => {
  selectInboundLinks(s.tree, ROOT_ID);
  selectInboundLinks(s.tree, ids.focus);
};
benchWith("selectors", "inbound links root + focus: after edit", afterEdit, inbound);
bench("selectors", "inbound links root + focus: cached", () => inbound(base));
benchWith("selectors", "trash items: after edit", afterEdit, (s) => selectTrashItems(s.tree));
bench("selectors", "trash items: cached", () => selectTrashItems(base.tree));
const zoomData = (s) => {
  selectChildSummaries(s.tree, ids.focus);
  for (const id of ids.focusChildren) selectCardMeta(s.tree, id);
};
benchWith("selectors", "zoom data (100 child metas + summaries): cold load", coldLoad, zoomData);
benchWith("selectors", "zoom data (100 child metas + summaries): after edit", afterEdit, zoomData);
bench("selectors", "zoom data (100 child metas + summaries): cached", () => zoomData(base));

const small = { cardId: ids.focus };
const big = args4k(ids.focus);
const bigBytes = Buffer.byteLength(JSON.stringify(big));
bench("registry", "callToolSync no-op (tiny args)", () =>
  registry.callToolSync("bench.noop", small, "ui"),
);
await benchAsync(
  "registry",
  "callTool no-op (tiny args, awaited)",
  () => small,
  (args) => registry.callTool("bench.noop", args, "ui"),
);
bench("registry", `validate() ${bigBytes} B argument`, () => validate(ITEMS_SCHEMA, big));
bench("registry", `callToolSync no-op (${bigBytes} B args)`, () =>
  registry.callToolSync("bench.noop4k", big, "ui"),
);
bench("registry", "checkCall rename (toolbar render)", () =>
  registry.checkCall("workspace.card.rename", { cardId: ids.focusNote, title: "x" }, "ui"),
);
await benchAsync(
  "registry",
  "callTool workspace.card.rename end-to-end (audited)",
  () => ({ cardId: ids.deepLeaf, title: nextTitle() }),
  (args) => registry.callTool("workspace.card.rename", args, "ui"),
);
benchWith(
  "registry",
  "reducer rename on the live store state (handler share)",
  () => ({ type: "rename", id: ids.deepLeaf, title: nextTitle(), stamp: STAMP }),
  (action) => reducer(store.getState(), action),
);
derive(
  "registry",
  "callTool overhead for rename (end-to-end − reducer)",
  "callTool workspace.card.rename end-to-end (audited)",
  "reducer rename on the live store state (handler share)",
);
benchWith(
  "registry",
  "listTools(ui): cold (after a registration change)",
  () => registry.register({ ...noopDef(), name: `bench.tmp${nextUnique()}` })(),
  () => registry.listTools("ui"),
);
bench("registry", "listTools(ui): memoised", () => registry.listTools("ui"));

/** A minimal tool definition to register and remove (clears the `listTools` memo). */
function noopDef() {
  return {
    name: "bench.tmp",
    title: "Tmp",
    description: "Benchmark tool.",
    inputSchema: { type: "object", properties: {} },
    annotations: READ_ONLY,
    exposedTo: ["ui"],
    handler: () => null,
  };
}

const live = () => store.getState();
bench("search", 'searchTitles "re" (many hits)', () =>
  searchTitles(live().tree, "re", live().ui.recent),
);
bench("search", 'searchTitles "budget 1"', () =>
  searchTitles(live().tree, "budget 1", live().ui.recent),
);
bench("search", 'quick switcher: workspace.search "re" (tool)', () =>
  registry.callToolSync("workspace.search", { query: "re" }, "ui"),
);
benchWith(
  "search",
  'searchContent "budget": cold describe cache',
  () => coldLoad().tree,
  (tree) => searchContent(tree, "budget", []),
);
bench("search", 'searchContent "budget": warm', () => searchContent(live().tree, "budget", []));
bench("search", "paletteCommands: blank query", () => paletteCommands(registry, live(), ""));
bench("search", 'paletteCommands "re"', () => paletteCommands(registry, live(), "re"));

const noteNode = selectNode(base.tree, ids.focusNote);
const focusNode = selectNode(base.tree, ids.focus);
const focusChildren = selectChildSummaries(base.tree, ids.focus);
const rootChildren = selectChildSummaries(base.tree, ROOT_ID);
bench("summarize", "summarize note (~200 chars)", () => summarizeCard(noteNode, []));
bench("summarize", "summarize container, 100 children", () =>
  summarizeCard(focusNode, focusChildren),
);
bench("summarize", "summarize root container", () => summarizeCard(base.tree, rootChildren));

/** Builds the focused card's full ctx and its 100 children's thumbnail ctx with new builders. */
function zoomContexts(source, state) {
  const host = {
    store: source,
    registry,
    mountChildGrid: () => ({ unmount: nothing }),
    mountChildIcons: () => ({ unmount: nothing }),
  };
  const focusId = state.ui.focusId;
  contextBuilderFor(host, focusId, "full").build(state);
  for (const child of selectNode(state.tree, focusId).children) {
    contextBuilderFor(host, child.id, "thumbnail").build(state);
  }
}

benchWith(
  "ctx",
  "zoom ctx: focus full + 100 thumbnails (new builders, warm selectors)",
  () => undefined,
  () => zoomContexts(store, store.getState()),
);
benchWith("ctx", "zoom ctx: focus full + 100 thumbnails (cold load)", coldLoad, (state) =>
  zoomContexts(createStore(reducer, state), state),
);
{
  const host = { store, registry, mountChildGrid: nothing, mountChildIcons: nothing };
  const builders = ids.focusChildren.map((id) => contextBuilderFor(host, id, "thumbnail"));
  const full = contextBuilderFor(host, ids.focus, "full");
  benchWith(
    "ctx",
    "ctx rebuild after setData on one child (101 existing builders)",
    () =>
      reducer(store.getState(), {
        type: "setData",
        id: ids.focusNote,
        data: { text: nextTitle() },
        stamp: STAMP,
      }),
    (state) => {
      full.build(state);
      for (const b of builders) b.build(state);
    },
  );
}

if (wanted("undo")) {
  const moveArgs = { cardId: ids.bundle, newParentId: ids.archive, index: 0 };
  const samplesMove = [];
  const samplesUndo = [];
  for (let i = 0; i < options.warmup + options.iterations; i++) {
    const t0 = performance.now();
    const moved = await registry.callTool("workspace.card.move", moveArgs, "ui");
    const t1 = performance.now();
    const undone = await registry.callTool("workspace.undo", {}, "ui");
    const t2 = performance.now();
    if (moved.isError || undone.isError) throw new Error("move/undo failed in the benchmark");
    if (i >= options.warmup) {
      samplesMove.push(t1 - t0);
      samplesUndo.push(t2 - t1);
    }
  }
  record("undo", "undo: move tool end-to-end (audit entry created)", samplesMove);
  record("undo", "undo: workspace.undo of that move", samplesUndo);
  const tree = store.getState().tree;
  const entryLog = createAuditLog();
  benchWith(
    "undo",
    "undo: audit entry creation (snapshots + record)",
    () => `entry-${nextUnique()}`,
    (id) =>
      entryLog.record({
        id,
        at: new Date().toISOString(),
        caller: "ui",
        tool: "workspace.card.move",
        args: moveArgs,
        before: snapshotsOf(tree, [ids.bundle]),
        after: snapshotsOf(tree, [ids.bundle]),
      }),
  );
}

facts.heapMb = {
  start: heapStart,
  tree: heapTree,
  warm: heapWarm,
  end: heapMb(),
  gc: typeof globalThis.gc === "function",
};
facts.auditEntries = audit.getEntries().length;
facts.auditBytes = JSON.stringify(audit.getEntries()).length;
finish(facts);
