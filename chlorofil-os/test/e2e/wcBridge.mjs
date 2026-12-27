/**
 * Lets a shell-generic suite written for a light-DOM shell run on the Web Components host page
 * (spec 10-shell-conformance §1 item 5, §3.1): `wc` renders in open shadow roots, which in-page
 * reads must walk, and gives the element's `commands` and `store` where the other hosts give
 * `window.__chlorofil`. `lib.mjs` turns it on for a suite whose default hosts leave `wc` out; a
 * suite that names `wc` walks the roots itself.
 *
 * Only the functions a suite sends to the page change: their DOM reads (`querySelector`, `closest`,
 * `activeElement`, …) become calls of the piercing versions `installPiercing` adds under names of
 * their own. The page's own code keeps the native ones, so the shell under test is as shipped.
 */
import { selectors } from "@playwright/test";

/**
 * Each DOM read a suite's page function makes, and the piercing one it gets. A listener for the
 * outbound events goes on `<chlorofil-workspace>`, which dispatches them (spec 09-architecture §6).
 */
const READS = [
  [
    /\.querySelector\(\s*(["'`])\[data-chlorofil-workspace\]\1\s*\)(?=\s*\.addEventListener\()/g,
    ".__pierceOne('chlorofil-workspace')",
  ],
  [/\bdocument\.body\.innerText\b/g, "document.__pierceText"],
  [/\.querySelectorAll\(/g, ".__pierceAll("],
  [/\.querySelector\(/g, ".__pierceOne("],
  [/\.getElementById\(/g, ".__pierceId("],
  [/\.closest\(/g, ".__pierceClosest("],
  [/\.matches\(/g, ".__pierceMatches("],
  [/\.parentElement\b/g, ".__pierceParent"],
  [/\.previousElementSibling\b/g, ".__pierceBefore"],
  [/(?<!classList)\.contains\(/g, ".__pierceContains("],
  [/\.elementFromPoint\(/g, ".__piercePoint("],
  [/\bdocument\.activeElement\b/g, "document.__pierceActive"],
];

/** `fn` with its DOM reads piercing; anything but a function comes back as it is. */
export function piercing(fn) {
  if (typeof fn !== "function") return fn;
  const source = READS.reduce((text, [read, by]) => text.replace(read, by), String(fn));
  return source === String(fn) ? fn : (0, eval)(`(${source})`);
}

/**
 * Adds the piercing reads to the page. They read the tree as it is drawn (the flattened tree): a
 * combinator crosses from a shadow root to its host, and a slotted element is in its slot.
 * `<chlorofil-card>`, which only `wc` has around a card, and a slot are no level for `>` (spec
 * 10-shell-conformance §3.1, §3.3).
 */
function installPiercing() {
  /** The element `el` is drawn in: its slot, its parent, or the host of its shadow root. */
  const above = (el) =>
    el.assignedSlot ??
    el.parentElement ??
    (el.parentNode instanceof ShadowRoot ? el.parentNode.host : null);
  /** Splits `text` at the top level (outside quotes, brackets and parentheses) by `isCut`. */
  const split = (text, isCut) => {
    const out = [""];
    let depth = 0;
    let quote = "";
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === "\\") {
        out[out.length - 1] += c + (text[++i] ?? "");
        continue;
      }
      if (quote) quote = c === quote ? "" : quote;
      else if (c === '"' || c === "'") quote = c;
      else if (c === "[" || c === "(") depth++;
      else if (c === "]" || c === ")") depth--;
      else if (depth === 0 && isCut(c)) {
        out.push(c, "");
        continue;
      }
      out[out.length - 1] += c;
    }
    return out;
  };
  const parsed = new Map();
  /** A selector list as `[{ compound, combinator }]` each, the combinator the one before it. */
  const parse = (selector) => {
    let list = parsed.get(selector);
    if (list) return list;
    list = split(selector, (c) => c === ",")
      .filter((_, i) => i % 2 === 0)
      .map((complex) => {
        const steps = [];
        let combinator = "";
        for (const token of split(complex.trim(), (c) => /[\s>+~]/.test(c))) {
          if (token === "") continue;
          if (/^\s$/.test(token)) combinator ||= " ";
          else if (/^[>+~]$/.test(token)) combinator = token;
          else {
            steps.push({ compound: token, combinator });
            combinator = "";
          }
        }
        return steps;
      });
    parsed.set(selector, list);
    return list;
  };
  const matches = (el, steps, at, scope) => {
    const { compound, combinator } = steps[at];
    if (compound === ":scope" ? el !== scope : !el.matches(compound)) return false;
    if (at === 0) return true;
    if (combinator === "+" || combinator === "~") {
      let before = el.previousElementSibling;
      while (before) {
        if (matches(before, steps, at - 1, scope)) return true;
        before = combinator === "~" ? before.previousElementSibling : null;
      }
      return false;
    }
    for (let up = above(el); up; up = above(up)) {
      if (matches(up, steps, at - 1, scope)) return true;
      if (combinator === ">" && !["chlorofil-card", "slot"].includes(up.localName)) return false;
    }
    return false;
  };
  const matchesAny = (el, selector, scope) =>
    parse(selector).some((steps) => matches(el, steps, steps.length - 1, scope));
  /** Every element drawn under `root`, in order: a host's shadow tree, a slot's assigned ones. */
  function* under(root) {
    const slotted = root instanceof HTMLSlotElement ? root.assignedElements() : [];
    for (const el of slotted.length > 0 ? slotted : (root.shadowRoot ?? root).children) {
      yield el;
      yield* under(el);
    }
  }
  const add = (proto, name, value) =>
    Object.defineProperty(proto, name, { configurable: true, ...value });
  for (const proto of [Document.prototype, DocumentFragment.prototype, Element.prototype]) {
    add(proto, "__pierceAll", {
      value(selector) {
        return [...under(this)].filter((el) => matchesAny(el, selector, this));
      },
    });
    add(proto, "__pierceOne", {
      value(selector) {
        for (const el of under(this)) if (matchesAny(el, selector, this)) return el;
        return null;
      },
    });
    add(proto, "__pierceId", {
      value(id) {
        return this.__pierceOne(`#${CSS.escape(id)}`);
      },
    });
  }
  add(Element.prototype, "__pierceClosest", {
    value(selector) {
      for (let el = this; el; el = above(el)) if (matchesAny(el, selector, this)) return el;
      return null;
    },
  });
  add(Element.prototype, "__pierceMatches", {
    value(selector) {
      return matchesAny(this, selector, this);
    },
  });
  add(Node.prototype, "__pierceParent", {
    get() {
      return this instanceof Element ? above(this) : this.parentElement;
    },
  });
  add(Element.prototype, "__pierceBefore", {
    get() {
      let parent = above(this);
      while (parent instanceof HTMLSlotElement) parent = above(parent);
      const drawn = (el) =>
        el instanceof HTMLSlotElement ? el.assignedElements().flatMap(drawn) : [el];
      const siblings = parent ? [...(parent.shadowRoot ?? parent).children].flatMap(drawn) : [];
      return siblings[siblings.indexOf(this) - 1] ?? null;
    },
  });
  add(Document.prototype, "__pierceText", {
    get() {
      const inner = [...under(this)].flatMap((el) => [...(el.shadowRoot?.children ?? [])]);
      return [this.body, ...inner].map((el) => el.innerText ?? "").join("\n");
    },
  });
  add(Object.prototype, "__pierceContains", {
    value(other) {
      if (!(this instanceof Node)) return this.contains(other);
      for (let node = other; node; node = node.assignedSlot ?? node.parentNode ?? node.host) {
        if (node === this) return true;
      }
      return false;
    },
  });
  add(Document.prototype, "__pierceActive", {
    get() {
      let el = this.activeElement;
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
      return el;
    },
  });
  add(Document.prototype, "__piercePoint", {
    value(x, y) {
      let el = this.elementFromPoint(x, y);
      while (el?.shadowRoot) {
        const inner = el.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === el) break;
        el = inner;
      }
      return el;
    },
  });
}

/**
 * Gives `window.__chlorofil` the members a native shell's host page gives it (spec
 * 10-shell-conformance §1 item 5) from `<chlorofil-workspace>`; undefined until the element has
 * booted and set its `assistant`, as the other hosts set all of it at once. Core is loaded as the
 * page sets its own hook, which only a dev build does (a production build has no `/src`).
 */
function installHook() {
  if (!location.pathname.endsWith("/host/elements.html")) return;
  let own;
  let core;
  let loading;
  Object.defineProperty(window, "__chlorofil", {
    configurable: true,
    get() {
      const element = document.querySelector("chlorofil-workspace");
      const registry = element?.commands;
      if (!own?.assistant || !core || !registry) return undefined;
      const { registerCardType, registerFunction, setFunctionPolicy } = core;
      return {
        ...own,
        registry,
        registerCardType,
        registerFunction,
        setFunctionPolicy,
        mount: element,
      };
    },
    set(value) {
      own = value;
      loading ??= import("/src/core/index.ts").then((mod) => (core = mod));
    },
  });
}

/** The Playwright calls that send a function to the page. */
const CALLS = ["evaluate", "evaluateAll", "evaluateHandle", "waitForFunction", "$eval", "$$eval"];

/** Makes `target`'s own `CALLS` send piercing functions, once. */
function bridgeCalls(target) {
  for (const name of CALLS) {
    const call = target[name];
    if (typeof call !== "function" || call.bridged) continue;
    target[name] = function (...args) {
      return call.apply(this, args.map(piercing));
    };
    target[name].bridged = true;
  }
}

/**
 * From the stage frame into its slotted title bar, and from the dock's frame to its slotted resize
 * handle: Playwright's own selectors skip slots.
 */
const SLOTTED = /^main\b.*\bnav\b|^aside\b.*\[data-dock-resize\]/;
const FLAT = "flat";
let registered;

/** Turns the bridge on for `context`: before its first page. */
export async function bridgeContext(context) {
  registered ??= selectors.register(FLAT, () => ({
    query: (root, selector) => root.__pierceOne(selector),
    queryAll: (root, selector) => root.__pierceAll(selector),
  }));
  await registered;
  await context.addInitScript(installPiercing);
  await context.addInitScript(installHook);
}

/** Turns the bridge on for `page`, its locators and its element handles. */
export async function bridgePage(page) {
  bridgeCalls(page);
  const { locator } = page;
  page.locator = function (selector, options) {
    const flat = typeof selector === "string" && SLOTTED.test(selector);
    return locator.call(this, flat ? `${FLAT}=${selector}` : selector, options);
  };
  bridgeCalls(Object.getPrototypeOf(page.locator("html")));
  const handle = await page.evaluateHandle(() => document.documentElement);
  for (
    let proto = Object.getPrototypeOf(handle);
    proto?.evaluate;
    proto = Object.getPrototypeOf(proto)
  ) {
    bridgeCalls(proto);
  }
  await handle.dispose();
}
