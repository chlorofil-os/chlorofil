/**
 * The native Lit shell (phase F5) on its host page (`hostPage("lit")`,
 * test/e2e/fixtures/host/lit.html): the checks of native-shell.mjs with `NATIVE_SHELL=lit`
 * (decision 240), the same DOM contract (spec 10-shell-conformance §3) as the Vue shell's.
 * Usage: npm run test:e2e -- lit-shell-criteria   (env: ONLY=V5,V26,..., DEBUG=1)
 */
process.env.NATIVE_SHELL = "lit";
await import("./native-shell.mjs");
