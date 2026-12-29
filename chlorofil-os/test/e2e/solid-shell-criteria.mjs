/**
 * The native Solid shell (decision 241, phase F5) on its host page (`hostPage("solid")`,
 * test/e2e/fixtures/host/solid.html): the checks of native-shell.mjs with `NATIVE_SHELL=solid`
 * (decision 240), the same DOM contract (spec 10-shell-conformance §3) as the Vue shell's.
 * Usage: npm run test:e2e -- solid-shell-criteria   (env: ONLY=V5,V26,..., DEBUG=1)
 */
process.env.NATIVE_SHELL = "solid";
await import("./native-shell.mjs");
