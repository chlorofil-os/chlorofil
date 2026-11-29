/**
 * Fails when two tracked or new (non-ignored) paths in the repo differ only by case: they collide
 * on case-insensitive filesystems (Windows, macOS). Part of `npm run check`.
 */
import { execFileSync } from "node:child_process";

const out = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "-z"], {
  cwd: new URL("../..", import.meta.url),
  encoding: "utf8",
});
const seen = new Map();
const clashes = [];
for (const path of new Set(out.split("\0").filter(Boolean))) {
  const key = path.toLowerCase();
  if (seen.has(key)) clashes.push(`${seen.get(key)}  ↔  ${path}`);
  else seen.set(key, path);
}
if (clashes.length) {
  console.error(`path-case: ${clashes.length} path(s) differ only by case:\n${clashes.join("\n")}`);
  process.exit(1);
}
console.log(`path-case: ${seen.size} paths, no case collisions`);
