/**
 * The native Vue shell (decision 222, phase F3) on its host page (`hostPage("vue")`): the checks
 * of native-shell.mjs with `NATIVE_SHELL=vue` (decision 240).
 * Usage: npm run test:e2e -- vue-shell-criteria   (env: ONLY=V5,V26,..., DEBUG=1)
 */
process.env.NATIVE_SHELL = "vue";
await import("./native-shell.mjs");
