/**
 * Loads a module with Node's own loader. Vitest keeps this file external
 * (vitest.config.e2e.mjs), so the suites it imports run as plain Node ESM: the functions they
 * hand to `page.evaluate` reach the browser as written.
 */

/** The module at `url`, imported by Node. */
export const load = (url) => import(url);
