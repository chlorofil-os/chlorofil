/**
 * The native Svelte shell (decision 222, phase F5) on its host page (`hostPage("svelte")`,
 * test/e2e/fixtures/host/svelte.html): the checks of native-shell.mjs with `NATIVE_SHELL=svelte`
 * (decision 240), the same DOM contract (spec 10-shell-conformance §3) as the Vue shell's.
 * Usage: npm run test:e2e -- svelte-shell-criteria   (env: ONLY=V5,V26,..., DEBUG=1)
 */
process.env.NATIVE_SHELL = "svelte";
await import("./native-shell.mjs");
