import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

/**
 * Rule options, not disables: see docs/architecture-patterns.md, "Disabled rules / casts". The
 * `src/core` blocks enforce the core boundary (spec 09-architecture §2): framework-free, and DOM-free outside
 * browser/. The last three keep the React layers acyclic: components never reach up into the
 * shell, card types or app state; card types never into the shell or app state; shell-common
 * holds framework-free shell rules on core alone; the Web
 * Components shell (src/elements) is vanilla DOM on core, shell-common and lib, plus
 * the stylesheet its shadow roots adopt.
 * Adapters and bindings import core and their own framework alone (spec 09-architecture §1); a non-React
 * framework is imported only by them and the e2e fixture counters (test/e2e/fixtures/host/demo, plan
 * decision 147), which, like card types, never reach the shell or app state; the fixture plugin
 * (test/e2e/fixtures/host/tally.ts) sees only the plugin API. The core unit tests
 * (`test/unit/core`, plan decision 109) import only core; the controller unit tests
 * (`test/unit/shell-common`, plan decision 229) core, shell-common, lib and the core tests' fixtures;
 * the binding unit tests (`test/unit/bindings`, plan decision 222) those, the bindings and their
 * frameworks. The native Vue shell (src/shells/vue, decision 222) imports Vue alone among the
 * frameworks, and only core, lib, shell-common, the built-ins, the Vue binding and itself; its
 * `.vue` files are compiled by @vitejs/plugin-vue and not linted (no Vue parser in the toolchain).
 * The native Svelte shell (src/shells/svelte) is the same with Svelte and the Svelte
 * binding; its `.svelte.ts` modules are linted as TypeScript, its `.svelte` files compiled by
 * @sveltejs/vite-plugin-svelte and not linted.
 * The native Solid shell (src/shells/solid, decision 241) is the same with Solid and the Solid
 * binding; its Solid JSX (`.tsx`, compiled by vite-plugin-solid) is linted and type-checked as
 * TypeScript, without the React hooks and refresh rules, which do not apply to Solid components.
 * The native Lit shell (src/shells/lit) is the same with Lit and the Lit binding.
 * The native wrappers (src/wrappers, decision 238) put the Web Components shell in a framework:
 * each `src/wrappers/<framework>.ts` (React, Vue, Svelte, Solid, Lit) imports that framework alone, core, the element
 * (`@/elements/workspace`) and the wrappers' framework-free half (`./workspace`, which imports no
 * framework); the wrapper demo pages (test/e2e/fixtures/host/wrappers) import their own framework,
 * and the Vue, Svelte, Solid and Lit host pages (test/e2e/fixtures/host/vue.ts, svelte.ts, solid.ts, lit.ts) their
 * shell and its framework alone.
 * `no-restricted-imports` blocks replace, not merge,
 * each other, so every block that sets it repeats `FRAMEWORKS`.
 */
const FRAMEWORK_PACKAGES = {
  vue: ["vue", "vue/*", "@vue/*"],
  svelte: ["svelte", "svelte/*"],
  solid: ["solid-js", "solid-js/*"],
  lit: ["lit", "lit/*", "@lit/*", "lit-html", "lit-html/*", "lit-element", "lit-element/*"],
  other: ["@angular/*", "preact", "preact/*"],
};
const FRAMEWORKS = {
  group: Object.values(FRAMEWORK_PACKAGES).flat(),
  message: "Only src/adapters, src/bindings, the native shells (src/shells/<framework>) and the e2e fixture counters import a non-React framework.",
};
const REACT = ["react", "react/*", "react-dom", "react-dom/*", "lucide-react"];
const CORE_ONLY = {
  regex: "^(@/(?!core(/|$))|\\.{1,2}/)",
  message: "src/adapters and src/bindings may import only from src/core (spec 09-architecture §1).",
};

/** What src/wrappers imports besides a framework: core's index, the element, the wrappers' own modules. */
const WRAPPER_IMPORTS = {
  regex: "^(@/(?!(core|elements/workspace)$)|\\.\\./)",
  message: "src/wrappers may import only @/core, @/elements/workspace and src/wrappers (decision 238).",
};

/** `src/wrappers/<fw>.ts`: that one framework, and `WRAPPER_IMPORTS`. */
const wrapperLayers = ["react", "vue", "svelte", "solid", "lit"].map((fw) => ({
  files: [`src/wrappers/${fw}.ts`],
  rules: {
    "no-restricted-imports": ["error", { patterns: [
      WRAPPER_IMPORTS,
      { group: [...(fw === "react" ? [] : REACT),
                ...Object.entries(FRAMEWORK_PACKAGES)
                  .filter(([name]) => name !== fw)
                  .flatMap(([, packages]) => packages)],
        message: `src/wrappers/${fw} imports only its own framework (decision 238).` },
    ] }],
  },
}));

/** `src/adapters/<fw>.ts` and `src/bindings/<fw>.ts`: core and that one framework only. */
const adapterLayers = ["react", "vue", "svelte", "solid", "lit"].map((fw) => ({
  files: [`src/adapters/${fw}.{ts,tsx}`, `src/bindings/${fw}.{ts,tsx}`],
  rules: {
    "no-restricted-imports": ["error", { patterns: [
      CORE_ONLY,
      { group: [...(fw === "react" ? [] : REACT),
                ...Object.entries(FRAMEWORK_PACKAGES)
                  .filter(([name]) => name !== fw)
                  .flatMap(([, packages]) => packages)],
        message: `src/adapters/${fw} and src/bindings/${fw} import only their own framework.` },
    ] }],
  },
}));

export default tseslint.config(
  {
    ignores: [
      "dist",
      "packages/*/dist",
      "test/e2e/out",
      "tmp",
      "test/e2e/fixtures/*",
      "!test/e2e/fixtures/host",
      "test/e2e/fixtures/host/*.mjs",
    ],
  },
  {
    extends: [
      js.configs.recommended,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],
      "@typescript-eslint/no-confusing-void-expression": ["error", { ignoreArrowShorthand: true }],
      "@typescript-eslint/no-meaningless-void-operator": "off",
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/core/contract/openapi.ts", "src/shell-common/strings.ts"],
    rules: { "max-lines": ["warn", { max: 500, skipBlankLines: true, skipComments: true }] },
  },
  {
    files: ["src/core/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: [...REACT, ...FRAMEWORKS.group],
          message: "src/core must stay framework-free (spec 09-architecture §2)." },
        { group: ["@/*", "!@/core", "!@/core/*",
                  "**/components/**", "**/shell/**", "**/builtins/**", "**/bindings/**",
                  "**/adapters/**", "**/state/**"],
          message: "src/core may import only from src/core (spec 09-architecture §1)." },
      ] }],
      "no-restricted-globals": ["error", "window", "document", "location", "history",
                                "localStorage", "sessionStorage", "navigator", "fetch",
                                "EventSource"],
    },
  },
  { files: ["src/core/browser/**/*.ts"], rules: { "no-restricted-globals": "off" } },
  {
    files: ["test/unit/core/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: [...REACT, ...FRAMEWORKS.group],
          message: "Core unit tests stay framework-free (plan decision 109)." },
        { regex: "^@/(?!core(/|$))|/src/(?!core/)",
          message: "Core unit tests import only src/core (plan decision 109)." },
      ] }],
    },
  },
  {
    files: ["test/unit/shell-common/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: [...REACT, ...FRAMEWORKS.group],
          message: "Controller unit tests stay framework-free (plan decision 229)." },
        { regex: "^@/(?!(core|shell-common|lib)(/|$))|/src/(?!(core|shell-common|lib)/)",
          message: "Controller unit tests import only src/core, src/shell-common and src/lib (plan decision 229)." },
      ] }],
    },
  },
  {
    files: ["test/unit/bindings/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { regex: "^@/(?!(core|shell-common|lib|bindings)(/|$))|/src/(?!(core|shell-common|lib|bindings)/)",
          message: "Binding unit tests import only src/core, src/shell-common, src/lib and src/bindings (plan decision 222)." },
      ] }],
    },
  },
  {
    files: ["test/unit/bindings/**/*.ts"],
    ignores: ["test/unit/bindings/react.test.ts"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/core/**", "src/adapters/**", "src/bindings/**", "src/wrappers/**"],
    rules: { "no-restricted-imports": ["error", { patterns: [FRAMEWORKS] }] },
  },
  {
    files: ["src/wrappers/workspace.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [
      { group: REACT, message: "src/wrappers/workspace.ts is framework-free (decision 238)." },
      FRAMEWORKS,
      WRAPPER_IMPORTS,
    ] }] },
  },
  ...wrapperLayers,
  {
    files: ["test/e2e/fixtures/host/wrappers/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { regex: "^(@|\\.{1,2})/(.*/)?(shell|state|shells)(/|$)",
          message: "The wrapper demo pages use the Web Components shell through src/wrappers alone." },
      ] }],
    },
  },
  {
    files: ["test/e2e/fixtures/host/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [FRAMEWORKS] }] },
  },
  {
    files: ["test/e2e/fixtures/host/vue.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: [...REACT,
                  ...Object.entries(FRAMEWORK_PACKAGES)
                    .filter(([name]) => name !== "vue")
                    .flatMap(([, packages]) => packages)],
          message: "The Vue host page mounts the native Vue shell: no React, no other framework (decision 222)." },
      ] }],
    },
  },
  {
    files: ["test/e2e/fixtures/host/svelte.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: [...REACT,
                  ...Object.entries(FRAMEWORK_PACKAGES)
                    .filter(([name]) => name !== "svelte")
                    .flatMap(([, packages]) => packages)],
          message: "The Svelte host page mounts the native Svelte shell: no React, no other framework (decision 222)." },
      ] }],
    },
  },
  {
    files: ["test/e2e/fixtures/host/lit.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: [...REACT,
                  ...Object.entries(FRAMEWORK_PACKAGES)
                    .filter(([name]) => name !== "lit")
                    .flatMap(([, packages]) => packages)],
          message: "The Lit host page mounts the native Lit shell: no React, no other framework." },
      ] }],
    },
  },
  {
    files: ["src/adapters/**/*.{ts,tsx}", "src/bindings/**/*.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { patterns: [CORE_ONLY] }] },
  },
  ...adapterLayers,
  { files: ["src/mount.tsx"], rules: { "react-refresh/only-export-components": "off" } },
  {
    files: ["src/components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        FRAMEWORKS,
        { regex: "^(@|\\.{1,2})/(.*/)?(shell|cards|state)(/|$)",
          message: "src/components may not import the shell, card types or app state." },
      ] }],
    },
  },
  {
    files: ["test/e2e/fixtures/host/demo/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { regex: "^(@|\\.{1,2})/(.*/)?(shell|state)(/|$)",
          message: "The fixture counters may not import the shell or app state." },
      ] }],
    },
  },
  {
    files: ["test/e2e/fixtures/host/tally.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { regex: "^(?!@/core/pluginApi$)",
          message: "A plugin imports only the public plugin API, @/core/pluginApi." },
      ] }],
    },
  },
  {
    files: ["src/elements/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: REACT,
          message: "src/elements is the Web Components shell: no React (spec 09-architecture §5)." },
        FRAMEWORKS,
        { regex: "^(@/(?!(core|shell-common|builtins|lib)(/|$)|index\\.css\\?inline$)|\\.\\./)",
          message: "src/elements may import only src/core, src/shell-common, src/builtins, src/lib and @/index.css?inline." },
      ] }],
    },
  },
  {
    files: ["src/shell-common/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: REACT,
          message: "src/shell-common is framework-free: every shell shares it." },
        FRAMEWORKS,
        { regex: "^(@/(?!(core|lib)(/|$))|\\.\\./)",
          message: "src/shell-common may import only from src/core and src/lib." },
      ] }],
    },
  },
  {
    files: ["src/shells/vue/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: REACT,
          message: "src/shells/vue is the native Vue shell: no React (decision 222)." },
        { group: Object.entries(FRAMEWORK_PACKAGES)
            .filter(([name]) => name !== "vue")
            .flatMap(([, packages]) => packages),
          message: "src/shells/vue imports Vue alone among the frameworks (decision 222)." },
        { regex: "^(@/(?!(core|lib|shell-common|builtins|bindings/vue|shells/vue)(/|$))|\\.\\./)",
          message: "src/shells/vue may import only src/core, src/lib, src/shell-common, src/builtins, src/bindings/vue and itself (decision 222)." },
      ] }],
    },
  },
  {
    files: ["src/shells/svelte/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: REACT,
          message: "src/shells/svelte is the native Svelte shell: no React (decision 222)." },
        { group: Object.entries(FRAMEWORK_PACKAGES)
            .filter(([name]) => name !== "svelte")
            .flatMap(([, packages]) => packages),
          message: "src/shells/svelte imports Svelte alone among the frameworks (decision 222)." },
        { regex: "^(@/(?!(core|lib|shell-common|builtins|bindings/svelte|shells/svelte)(/|$))|\\.\\./)",
          message: "src/shells/svelte may import only src/core, src/lib, src/shell-common, src/builtins, src/bindings/svelte and itself (decision 222)." },
      ] }],
    },
  },
  {
    files: ["src/shells/solid/**/*.{ts,tsx}"],
    rules: {
      "no-unassigned-vars": "off",
      "no-restricted-imports": ["error", { patterns: [
        { group: REACT,
          message: "src/shells/solid is the native Solid shell: no React (decision 222)." },
        { group: Object.entries(FRAMEWORK_PACKAGES)
            .filter(([name]) => name !== "solid")
            .flatMap(([, packages]) => packages),
          message: "src/shells/solid imports Solid alone among the frameworks (decision 222)." },
        { regex: "^(@/(?!(core|lib|shell-common|builtins|bindings/solid|shells/solid)(/|$))|\\.\\./)",
          message: "src/shells/solid may import only src/core, src/lib, src/shell-common, src/builtins, src/bindings/solid and itself (decision 241)." },
      ] }],
      ...Object.fromEntries(
        [...Object.keys(reactHooks.configs.recommended.rules), "react-refresh/only-export-components"]
          .map((rule) => [rule, "off"]),
      ),
    },
  },
  {
    files: ["src/shells/lit/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: REACT,
          message: "src/shells/lit is the native Lit shell: no React (decision 222)." },
        { group: Object.entries(FRAMEWORK_PACKAGES)
            .filter(([name]) => name !== "lit")
            .flatMap(([, packages]) => packages),
          message: "src/shells/lit imports Lit alone among the frameworks (decision 222)." },
        { regex: "^(@/(?!(core|lib|shell-common|builtins|bindings/lit|shells/lit)(/|$))|\\.\\./)",
          message: "src/shells/lit may import only src/core, src/lib, src/shell-common, src/builtins, src/bindings/lit and itself." },
      ] }],
    },
  },
  {
    files: ["src/builtins/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [
        { group: REACT,
          message: "src/builtins are the framework-free built-in card types: no React (decision 220)." },
        FRAMEWORKS,
        { regex: "^(@/(?!(core|shell-common|lib)(/|$))|\\.\\./)",
          message: "src/builtins may import only src/core, src/shell-common and src/lib (decision 220)." },
      ] }],
    },
  },
  {
    files: ["test/e2e/*.mjs", "scripts/*.mjs"],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
        PushEvent: "readonly",
        NotificationEvent: "readonly",
      },
    },
    rules: { "no-undef": "error" },
  },
);
