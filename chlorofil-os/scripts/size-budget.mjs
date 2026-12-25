/**
 * Size budget per shell package (decisions 244, 296), part of `npm run check` after `build:packages`.
 * A package's size is the gzip -9 sum of every `.js` file in its built `packages/<name>/dist`
 * (its entry plus chunks; `@chlorofil-os/core`, `@chlorofil-os/elements` and the framework stay
 * external imports, scripts/packages.mjs). Prints each size against `BUDGETS` (bytes) and exits 1
 * when one is over. No browser, no network.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { PACKAGES_DIR } from "./packages.mjs";

/** Gzip budget in bytes per shell package: its size measured at decision 296 plus about 10 %. */
const BUDGETS = {
  react: 250 * 1024,
  elements: 264 * 1024,
  vue: 273 * 1024,
  svelte: 283 * 1024,
  solid: 273 * 1024,
  lit: 263 * 1024,
};

/** Every `.js` file under `dir`. */
function jsFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return jsFiles(path);
    return path.endsWith(".js") ? [path] : [];
  });
}

const over = [];
for (const [name, budget] of Object.entries(BUDGETS)) {
  const size = jsFiles(join(PACKAGES_DIR, name, "dist")).reduce(
    (sum, file) => sum + gzipSync(readFileSync(file), { level: 9 }).length,
    0,
  );
  const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
  console.log(`size-budget: ${name.padEnd(9)} ${kb(size).padStart(9)} / ${kb(budget)}`);
  if (size > budget) over.push(name);
}

if (over.length > 0) {
  console.error(`size-budget: over budget (decisions 244, 296): ${over.join(", ")}`);
  process.exit(1);
}
