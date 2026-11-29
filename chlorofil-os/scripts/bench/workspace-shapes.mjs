/**
 * Workspace shapes shared by scripts/gen-workspace.mjs (export files to import by hand) and
 * scripts/bench/core-bench.mjs (the skewed rows of `bench:core`): the seeded
 * showcase, scale and skewed trees. Plain data, no core imports; deterministic per seed and `now`.
 */
/** Mulberry32: a small seeded PRNG in [0, 1). */
export function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = (
  "budget report plan review sprint invoice roadmap design research meeting launch market " +
  "finance hiring backlog release metrics audit vendor contract goal quarter retro ideas archive " +
  "summary feedback prototype testing support onboarding policy brief workshop pitch"
).split(" ");

const CLIENTS = [
  ["Northwind Traders", ["Website relaunch", "Q4 campaign", "Brand guidelines"]],
  ["Acme Studio", ["Mobile app", "Pitch deck"]],
  ["Globex Health", ["Patient portal", "Compliance audit", "Newsletter", "Annual report"]],
  ["Umbrella Foods", ["Packaging refresh"]],
];

const LONG_TEXT = [
  "# Weekly sync",
  "",
  "Agenda: status per client, blockers, hiring, next week's priorities.",
  "",
  ...Array.from(
    { length: 40 },
    (_, i) =>
      `${i + 1}. ${WORDS[i % WORDS.length]} — follow up with the team on the ${WORDS[(i * 7) % WORDS.length]} items and record the decision in the client card.`,
  ),
].join("\n");

/**
 * The workspace tree for `opts` (`profile`, `seed`, `cards`, `wide`, `deep`, `hot`, `trashed`): the
 * showcase structure, then (profile `scale`) random containers / notes / links until `opts.cards`
 * cards exist outside the root, or (profile `skewed`) the extreme shapes. Trash dates are relative
 * to `now`. Returns the root, the card count and (skewed) the ids of the shapes.
 */
export function buildWorkspace(opts, now = Date.now()) {
  const rand = prng(opts.seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const hex = (len) =>
    Array.from({ length: len }, () => Math.floor(rand() * 16).toString(16)).join("");
  const newId = () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
  const sentence = (min) => {
    const parts = [];
    while (parts.join(" ").length < min) parts.push(pick(WORDS));
    const text = parts.join(" ");
    return `${text[0].toUpperCase()}${text.slice(1)}.`;
  };
  let count = 0;
  const ids = {};
  const live = [];
  const open = [];
  const card = (parent, type, title, data = {}, extra = {}) => {
    const node = {
      id: newId(),
      title,
      autoTitle: false,
      type,
      data,
      capabilities: {},
      children: [],
      ...extra,
    };
    if (parent) {
      parent.children.push(node);
      count += 1;
    }
    if (!extra.binned && type !== "trash") {
      live.push(node);
      if (type === "container") open.push(node);
    }
    return node;
  };
  const container = (parent, title) => card(parent, "container", title);
  const note = (parent, title, text = sentence(160)) => card(parent, "note", title, { text });
  const link = (parent, target) =>
    card(parent, "link", target.title, { target: { ref: target.id } }, { autoTitle: true });

  const root = card(
    undefined,
    "container",
    "Studio workspace",
    {},
    {
      id: "root",
      capabilities: { canDelete: false, canResize: false, canMove: false },
    },
  );
  const trash = card(root, "trash", "Trash", { retentionDays: 30 });

  const inbox = container(root, "Inbox");
  for (let i = 0; i < 6; i++) note(inbox, `Idea: ${pick(WORDS)} ${pick(WORDS)}`);

  const clients = container(root, "Clients");
  const projects = [];
  for (const [name, list] of CLIENTS) {
    const client = container(clients, name);
    note(client, "Contacts", "Main contact: Jo Doe, jo@example.com, +1 555 0100.");
    for (const title of list) {
      const project = container(client, title);
      projects.push(project);
      note(project, "Brief", sentence(400));
      const tasks = container(project, "Tasks");
      for (let i = 0; i < 3 + Math.floor(rand() * 5); i++) note(tasks, `Task: ${pick(WORDS)}`);
      if (rand() < 0.5) container(project, "Assets");
    }
  }

  const meetings = container(root, "Meetings");
  note(meetings, "Weekly sync (long note)", LONG_TEXT);
  note(meetings, "Kickoff notes");

  const reading = container(root, "Reading list");
  for (const target of projects.slice(0, 6)) link(reading, target);
  link(reading, inbox.children[0]);
  card(reading, "link", "Broken link", { target: { ref: newId() } }, { autoTitle: false });

  const grid = container(root, "Big grid (60 children)");
  for (let i = 0; i < 60; i++) {
    if (i % 3 === 0) container(grid, `Folder ${i + 1}`);
    else note(grid, `Card ${i + 1}`);
  }

  let deep = container(root, "Deep nesting");
  for (let level = 2; level <= 8; level++) deep = container(deep, `Level ${level}`);
  note(deep, "Bottom of the chain");

  const edge = container(root, "Edge cases");
  container(edge, "Empty container");
  note(
    edge,
    "A very long title that keeps going to check truncation in tiles, breadcrumbs and the panel",
  );
  note(edge, "Ünïcödé · 日本語のタイトル · 🚀 emoji");
  note(edge, "عنوان بالعربية (RTL)");
  note(edge, "Empty note", "");

  const trashed = (from, index, daysAgo) => ({
    bin: "trash",
    from: from.id,
    index,
    at: new Date(now - daysAgo * 86_400_000).toISOString(),
  });
  const gone = card(trash, "container", "Old campaign", {}, { binned: trashed(clients, 0, 2) });
  note(gone, "Old campaign brief");
  card(trash, "note", "Deleted idea", { text: sentence(80) }, { binned: trashed(inbox, 1, 10) });
  card(
    trash,
    "note",
    "Purges soon",
    { text: "Trashed 29 days ago." },
    {
      binned: trashed(inbox, 0, 29),
    },
  );

  if (opts.profile === "scale") {
    const parents = open.slice(1);
    while (count < opts.cards) {
      const parent = rand() < 0.5 ? pick(parents.slice(-40)) : pick(parents);
      const roll = rand();
      if (roll < 0.35) parents.push(container(parent, `${pick(WORDS)} ${count + 1}`));
      else if (roll < 0.9) note(parent, `Note ${pick(WORDS)} ${count + 1}`);
      else link(parent, pick(live));
    }
  }
  if (opts.profile === "skewed") {
    const wide = container(root, `Wide (${opts.wide} children)`);
    for (let i = 0; i < opts.wide; i++) {
      if (i % 4 === 0) container(wide, `Wide folder ${i + 1}`);
      else note(wide, `Wide card ${i + 1}`, sentence(60));
    }
    let chain = container(root, `Deep chain (${opts.deep} levels)`);
    ids.chainTop = chain.id;
    for (let level = 2; level <= opts.deep; level++) chain = container(chain, `Depth ${level}`);
    const bottom = note(chain, `Bottom at depth ${opts.deep + 1}`);
    const hotTarget = note(root, "Hot target (linked from everywhere)", sentence(120));
    const hot = container(root, `Hot links (${opts.hot} links to one card)`);
    for (let i = 0; i < opts.hot; i++) link(i % 2 ? hot : pick(open.slice(1)), hotTarget);
    for (let i = 0; i < opts.trashed; i++) {
      const extra = { binned: trashed(pick(open.slice(1)), 0, (i % 28) + 1) };
      if (i % 5 === 0) {
        const item = card(trash, "container", `Trashed folder ${i + 1}`, {}, extra);
        note(item, "Inside a trashed folder");
        if (i % 25 === 0) link(item, hotTarget);
      } else {
        card(trash, "note", `Trashed note ${i + 1}`, { text: sentence(40) }, extra);
      }
    }
    const huge = [];
    while (huge.join("\n").length < 95_000) huge.push(sentence(200));
    const hugeNote = note(root, "Huge note (~95,000 characters)", huge.join("\n").slice(0, 95_000));
    Object.assign(ids, {
      wide: wide.id,
      wideChild: wide.children[1].id,
      wideFolder: wide.children[0].id,
      chainBottom: bottom.id,
      hotTarget: hotTarget.id,
      hot: hot.id,
      huge: hugeNote.id,
      inbox: inbox.id,
      trash: trash.id,
      trashItem: trash.children.at(-1).id,
    });
  }
  return { root, count, ids };
}

/** The uniform workspace's vocabulary (the benchmark's search rows query it). */
export const UNIFORM_WORDS = (
  "alpha budget report plan review sprint client invoice roadmap design research meeting notes " +
  "draft launch market finance hiring backlog release metrics audit vendor contract goal team " +
  "quarter retro ideas archive summary feedback prototype testing support onboarding policy"
).split(" ");

/**
 * A seeded workspace of exactly `n` cards: root → Projects → Client A → Focus (100 children: notes,
 * containers, links), a Bundle subtree of ~50 cards (depth 6) to move and copy, an Archive to move
 * it into, a trash holding ~2% of the cards, and a random fill (containers 40%, notes with ~200
 * characters 50%, links 10%) down to depth 8. Returns the persisted payload and the ids the
 * measurements use.
 */
export function buildUniform(n, seed) {
  const rand = prng(seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const hex = (len) =>
    Array.from({ length: len }, () => Math.floor(rand() * 16).toString(16)).join("");
  const newId = () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
  const word = () => pick(UNIFORM_WORDS);
  const sentence = () => {
    const parts = [];
    while (parts.join(" ").length < 200) parts.push(word());
    return `${parts.join(" ")}.`;
  };
  let count = 0;
  const live = [];
  const containers = [];
  const notes = [];
  const open = [];
  const card = (parent, type, depth, fields = {}, hidden = false) => {
    count += 1;
    const k = count;
    const title =
      type === "note" ? `Note ${word()} ${k}` : `${word()[0].toUpperCase()}${word().slice(1)} ${k}`;
    const node = {
      id: newId(),
      title,
      autoTitle: false,
      type,
      data: type === "note" ? { text: sentence() } : {},
      capabilities: {},
      children: [],
      ...fields,
    };
    if (parent) parent.children.push(node);
    if (!hidden) {
      live.push(node);
      if (type === "container") containers.push({ node, depth });
      if (type === "container" && depth < 7) open.push({ node, depth });
      if (type === "note") notes.push({ node, depth });
    }
    return node;
  };
  const targeted = new Set();
  const link = (parent, depth) => {
    const target = pick(live);
    targeted.add(target.id);
    return card(parent, "link", depth, {
      title: target.title,
      autoTitle: true,
      data: { target: { ref: target.id } },
    });
  };
  const root = card(undefined, "container", 0, {
    id: "root",
    title: "ChloroFilOS Workspace",
    capabilities: { canDelete: false, canResize: false, canMove: false },
  });
  const trash = card(root, "trash", 1, { title: "Trash", data: { retentionDays: 30 } }, true);
  const projects = card(root, "container", 1, { title: "Projects" });
  const archive = card(root, "container", 1, { title: "Archive" });
  const client = card(projects, "container", 2, { title: "Client A" });
  const focus = card(client, "container", 3, { title: "Focus" });
  for (let i = 0; i < 100; i++) {
    if (i % 10 === 9) link(focus, 4);
    else if (i % 2 === 0) card(focus, "note", 4);
    else {
      const box = card(focus, "container", 4);
      const kids = Math.floor(rand() * 4);
      for (let j = 0; j < kids; j++) card(box, "note", 5);
    }
  }
  const bundle = card(projects, "container", 2, { title: "Bundle" });
  let level = [bundle];
  for (let depth = 3; depth <= 7 && count < n; depth++) {
    const next = [];
    for (const parent of level) {
      for (let j = 0; j < 2; j++)
        next.push(card(parent, depth === 7 ? "note" : "container", depth));
    }
    level = next.slice(0, 16);
  }
  const trashItems = Math.round(n * 0.02);
  for (let i = 0; i < trashItems; i++) {
    const from = pick(containers).node;
    const at = new Date(Date.UTC(2026, 9, 1) + i * 3_600_000).toISOString();
    const binned = { bin: "trash", from: from.id, index: 0, at };
    const item = card(trash, i % 2 ? "note" : "container", 2, { binned }, true);
    if (item.type === "container") card(item, "note", 3, {}, true);
  }
  const recentTail = [];
  while (count < n) {
    const roll = rand();
    const parent = rand() < 0.5 ? pick(open.slice(-30)) : pick(open);
    const depth = parent.depth + 1;
    if (roll < 0.4) card(parent.node, "container", depth);
    else if (roll < 0.9) card(parent.node, "note", depth);
    else link(parent.node, depth);
    if (recentTail.length < 10 && rand() < 0.01) recentTail.push(live.at(-1).id);
  }
  const unlinked = notes.filter((c) => !targeted.has(c.node.id));
  const deepest = unlinked.reduce((a, b) => (b.depth > a.depth ? b : a));
  const linkedNote = notes.find((c) => targeted.has(c.node.id));
  const focusNote = focus.children.find((c) => c.type === "note");
  const focusBox = focus.children.find((c) => c.type === "container" && c.children.length > 0);
  const payload = {
    tree: root,
    ui: {
      focusId: focus.id,
      expandedRows: ["root", projects.id, client.id, focus.id],
      recent: recentTail,
      pinned: live.slice(10, 15).map((c) => c.id),
      theme: "dark",
    },
  };
  return {
    payload,
    ids: {
      focus: focus.id,
      bundle: bundle.id,
      archive: archive.id,
      projects: projects.id,
      trash: trash.id,
      trashItem: trash.children[0].id,
      deepLeaf: deepest.node.id,
      deepDepth: deepest.depth,
      focusNote: focusNote.id,
      focusLeaf: focusBox.children[0].id,
      focusChildren: focus.children.map((c) => c.id),
      allContainers: containers.map((c) => c.node.id),
      otherLeaf: unlinked[Math.floor(unlinked.length / 2)].node.id,
      linkedNote: linkedNote.node.id,
    },
  };
}
