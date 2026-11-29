/**
 * Svelte compiler options for every `@sveltejs/vite-plugin-svelte` build (the dev server, the e2e
 * host builds, `build:packages`). In the native Svelte shell (src/shells/svelte, decision 240) two
 * warning families are by design and filtered: `state_referenced_locally`, since a shell
 * component reads its `shell` prop and a keyed row its card id once (neither changes for the
 * component's life), and `a11y_*`, since its DOM is the shell conformance contract every shell
 * renders alike (spec 10-shell-conformance §3). Everything else, and every other Svelte file,
 * warns as usual.
 *
 * @type {import("@sveltejs/vite-plugin-svelte").SvelteConfig}
 */
export default {
  compilerOptions: {
    warningFilter: (warning) =>
      !(
        /(^|[\\/])src[\\/]shells[\\/]svelte[\\/]/.test(warning.filename ?? "") &&
        (warning.code === "state_referenced_locally" || warning.code.startsWith("a11y_"))
      ),
  },
};
