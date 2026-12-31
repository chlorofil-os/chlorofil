#!/usr/bin/env node
/**
 * Comment audit for ChloroFilOS. Allowed: block comments that lead a definition
 * (function, class, interface, type, enum, module-level variable, function-valued
 * variable/property, class or interface member, enum member) or sit before the first
 * statement (file header), plus tooling directives. Everything else is reported.
 *
 * Usage: node chlorofil-os/scripts/comment-audit.mjs [--diff [base]] [paths...]
 *        node chlorofil-os/scripts/comment-audit.mjs --same-code [base]   (every file changed since base, default HEAD,
 *        must print identically with comments removed; reports the ones that do not)
 *   paths default to chlorofil-os/{src,e2e,scripts,test} and chlorofil-os/*.{js,ts}
 *   --diff reports only findings on lines added since base (default HEAD), plus untracked files.
 * Exit code 1 when anything is reported.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, statSync, readdirSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const repo = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const app = path.join(repo, "chlorofil-os");
const ts = loadTypescript();

/** TypeScript from the app's own dependencies. */
function loadTypescript() {
  if (!existsSync(path.join(app, "node_modules", "typescript"))) {
    throw new Error("comment-audit: typescript not installed (run npm ci in chlorofil-os/)");
  }
  return createRequire(path.join(app, "package.json"))("typescript");
}

const args = process.argv.slice(2);

/** Prints a source with comments and empty JSX expressions removed, for comparing code only. */
function codeOnly(text, file) {
  const kind = file.endsWith("x")
    ? ts.ScriptKind.TSX
    : file.endsWith(".ts")
      ? ts.ScriptKind.TS
      : ts.ScriptKind.JS;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const drop = (ctx) => (root) => {
    const v = (n) => {
      if (
        (ts.isJsxElement(n) || ts.isJsxFragment(n)) &&
        n.children.some((c) => ts.isJsxExpression(c) && !c.expression)
      ) {
        const kids = n.children.filter((c) => !(ts.isJsxExpression(c) && !c.expression));
        n = ts.isJsxElement(n)
          ? ctx.factory.updateJsxElement(n, n.openingElement, kids, n.closingElement)
          : ctx.factory.updateJsxFragment(n, n.openingFragment, kids, n.closingFragment);
      }
      return ts.visitEachChild(n, v, ctx);
    };
    return ts.visitNode(root, v);
  };
  const out = ts.transform(sf, [drop]).transformed[0];
  return ts
    .createPrinter({ removeComments: true })
    .printFile(out)
    .replace(/^\s*\n/gm, "");
}

if (args[0] === "--same-code") {
  const base = args[1] ?? "HEAD";
  const changed = execFileSync("git", ["diff", "--name-only", base, "--", "chlorofil-os"], {
    cwd: repo,
    encoding: "utf8",
  })
    .split("\n")
    .filter((f) => /\.(tsx?|m?jsx?)$/.test(f) && existsSync(path.join(repo, f)));
  const bad = changed.filter((f) => {
    const before = execFileSync("git", ["show", `${base}:${f}`], {
      cwd: repo,
      encoding: "utf8",
      maxBuffer: 1 << 26,
    });
    return codeOnly(before, f) !== codeOnly(readFileSync(path.join(repo, f), "utf8"), f);
  });
  for (const f of bad) console.log(`${f}: code differs from ${base}, not only comments`);
  console.log(
    `same-code: ${changed.length - bad.length}/${changed.length} changed file(s) differ only in comments`,
  );
  process.exit(bad.length ? 1 : 0);
}
let diffBase = null;
const paths = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--diff")
    diffBase =
      args[i + 1] && !args[i + 1].includes("/") && !existsSync(args[i + 1]) ? args[++i] : "HEAD";
  else paths.push(path.resolve(args[i]));
}
if (paths.length === 0) {
  for (const dir of ["src", "scripts", "test"]) paths.push(path.join(app, dir));
  for (const f of readdirSync(app)) if (/\.(m?js|ts)$/.test(f)) paths.push(path.join(app, f));
}

const EXT = /\.(tsx?|m?jsx?)$/;
function collect(p, out) {
  const st = statSync(p);
  if (st.isDirectory()) {
    for (const f of readdirSync(p))
      if (f !== "node_modules" && f !== "dist" && f !== "out") collect(path.join(p, f), out);
  } else if (EXT.test(p)) out.push(p);
  return out;
}
const files = paths.flatMap((p) => collect(p, []));

const DIRECTIVE =
  /^(\/\/\/\s*<reference|\/\/\s*(eslint-|@ts-|prettier-ignore|#region|#endregion)|\/\*\s*(eslint[- ]|global |@vite-ignore|prettier-ignore|[@#]__PURE__))/;

const CODE =
  /^(const|let|var|return|if|for|while|import|export|await|function|throw)\b|^[\w$.]+ ?=[^=>]|^[)}\]];?$|^[\w$.]+\(.*\);?$|^<\/?[A-Za-z]/;

const DEF_KINDS = new Set([
  ts.SyntaxKind.FunctionDeclaration,
  ts.SyntaxKind.ClassDeclaration,
  ts.SyntaxKind.InterfaceDeclaration,
  ts.SyntaxKind.TypeAliasDeclaration,
  ts.SyntaxKind.EnumDeclaration,
  ts.SyntaxKind.EnumMember,
  ts.SyntaxKind.ModuleDeclaration,
  ts.SyntaxKind.MethodDeclaration,
  ts.SyntaxKind.MethodSignature,
  ts.SyntaxKind.PropertyDeclaration,
  ts.SyntaxKind.PropertySignature,
  ts.SyntaxKind.Constructor,
  ts.SyntaxKind.GetAccessor,
  ts.SyntaxKind.SetAccessor,
  ts.SyntaxKind.IndexSignature,
  ts.SyntaxKind.CallSignature,
  ts.SyntaxKind.ExportAssignment,
]);

const isFn = (n) =>
  !!n &&
  (ts.isArrowFunction(n) ||
    ts.isFunctionExpression(n) ||
    ts.isClassExpression(n) ||
    (ts.isCallExpression(n) && n.arguments.some(isFn)) ||
    ((ts.isAsExpression(n) || ts.isSatisfiesExpression?.(n) || ts.isParenthesizedExpression(n)) &&
      isFn(n.expression)));

function isDefinition(n) {
  if (DEF_KINDS.has(n.kind)) return true;
  if (ts.isVariableStatement(n)) {
    return (
      ts.isSourceFile(n.parent) || n.declarationList.declarations.some((d) => isFn(d.initializer))
    );
  }
  if (ts.isPropertyAssignment(n)) return isFn(n.initializer);
  return false;
}

function changedLines(file) {
  const rel = path.relative(repo, file);
  const tracked = execFileSync("git", ["ls-files", "--", rel], {
    cwd: repo,
    encoding: "utf8",
  }).trim();
  if (!tracked) return null;
  const out = execFileSync("git", ["diff", "-U0", diffBase, "--", rel], {
    cwd: repo,
    encoding: "utf8",
  });
  const set = new Set();
  for (const m of out.matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)) {
    const start = +m[1],
      len = m[2] === undefined ? 1 : +m[2];
    for (let i = 0; i < len; i++) set.add(start + i);
  }
  return set;
}

let total = 0;
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const kind = file.endsWith("x")
    ? ts.ScriptKind.TSX
    : file.endsWith(".ts")
      ? ts.ScriptKind.TS
      : ts.ScriptKind.JS;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const headerEnd = sf.statements.length ? sf.statements[0].getStart(sf) : text.length;
  const comments = new Map();
  const add = (r, owner, trailing) => {
    const c = comments.get(r.pos) ?? { r, owners: [], trailing: false };
    if (owner) c.owners.push(owner);
    c.trailing ||= trailing;
    comments.set(r.pos, c);
  };
  const visit = (n) => {
    if (n.kind !== ts.SyntaxKind.JsxText) {
      for (const r of ts.getLeadingCommentRanges(text, n.pos) ?? []) add(r, n, false);
      for (const r of ts.getTrailingCommentRanges(text, n.end) ?? []) add(r, null, true);
    }
    for (const c of n.getChildren(sf)) visit(c);
  };
  visit(sf);

  const keep = diffBase ? changedLines(file) : null;
  const findings = [];
  for (const { r, owners, trailing } of [...comments.values()].sort((a, b) => a.r.pos - b.r.pos)) {
    const body = text.slice(r.pos, r.end);
    if (DIRECTIVE.test(body)) continue;
    const block = r.kind === ts.SyntaxKind.MultiLineCommentTrivia;
    const header = r.end <= headerEnd;
    const onDef = !trailing && owners.some(isDefinition);
    let why = null;
    if (trailing && !header) why = "trailing comment";
    else if (header || onDef)
      why = block ? null : "line comment on a definition (use a block comment)";
    else
      why = CODE.test(body.replace(/^\/[/*]\s*|\*\/$/g, "").trim())
        ? "commented-out code"
        : "narrative comment inside a body";
    if (
      why &&
      /\{\s*$/.test(text.slice(Math.max(0, r.pos - 20), r.pos)) &&
      /\}/.test(text.slice(r.end, r.end + 5))
    )
      why = "JSX comment";
    if (!why) continue;
    const line = sf.getLineAndCharacterOfPosition(r.pos).line + 1;
    if (keep && !keep.has(line)) continue;
    findings.push(
      `${path.relative(repo, file)}:${line}: ${why}: ${body.split("\n")[0].trim().slice(0, 100)}`,
    );
  }
  total += findings.length;
  if (findings.length) console.log(findings.join("\n"));
}
console.log(
  `comment-audit: ${total} finding(s) in ${files.length} file(s)${diffBase ? ` (diff vs ${diffBase})` : ""}`,
);
process.exit(total ? 1 : 0);
