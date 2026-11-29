/**
 * The `chlorofil` Tailwind preset (spec 05-shell §8–§9): the shadcn/ui token contract (Tailwind 3
 * form) plus the `--chlorofil-*` tokens, each read with its shadcn fallback; the font stacks start
 * with `--chlorofil-font-sans` / `--chlorofil-font-mono` (unset: the system stacks), so a host
 * sets Inter or Geist by token (it loads the font itself). A host app adds
 * `presets: [chlorofilPreset]` and spreads `chlorofilContent` into its own `content`, which
 * replaces a preset's `content` rather than merging with it.
 */

import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The library's own files, for a host app's `content`: absolute, anchored to this file, so a host
 * whose cwd is elsewhere scans these files, not its own `src`.
 */
export const chlorofilContent = [
  join(dirname(fileURLToPath(import.meta.url)), "src/**/*.{ts,tsx}"),
];

/**
 * `@tailwindcss/forms` with `strategy: "class"` when it resolves, none otherwise (plan decision
 * 113): an optional extension. Its `form-*` classes refine the shared control classes
 * (`shell-common/classes.ts`), which style every native control fully without it.
 */
function formsPlugin() {
  try {
    const forms = createRequire(import.meta.url)("@tailwindcss/forms");
    return [forms({ strategy: "class" })];
  } catch (error) {
    if (error && error.code === "MODULE_NOT_FOUND") return [];
    throw error;
  }
}

/** DS §1.7 `ease-out-expo`. */
const OUT_EXPO = "cubic-bezier(0.16, 1, 0.3, 1)";

/**
 * `ms` times the motion scale (decision 207, DS §1.7): `--chlorofil-motion-scale` on any ancestor,
 * 1 when unset, 0 no motion. Written without spaces, as Tailwind's `animation` parser splits a
 * value at spaces outside one level of parentheses.
 */
const scaled = (ms) => `calc(${ms}ms*var(--chlorofil-motion-scale,1))`;

/**
 * DS §1.7 `transition-state`: 220ms `ease-out-expo` times the motion scale, the zoom's size change
 * (spec 02-card-types §1). No fill mode, so no transform stays on the stage body once the
 * animation ends. The preset's `duration-state` and `duration-enter` (150ms, overlays entering and
 * leaving, decision 184) are the same tokens as utilities, and the default `transition-*`
 * duration (150ms) scales too; the zoom's view transition is timed to them by
 * shell-common/zoomTransition.ts, the Web Animations by shell-common/motion.ts.
 */
const TRANSITION_STATE = `${scaled(220)} ${OUT_EXPO}`;

/**
 * Colours map as shadcn/ui's Tailwind 3 `tailwind.config` (`hsl(var(--x))`). The optional
 * `chlorofil.*` colours read their shadcn fallback and use `<alpha-value>`: Tailwind 3 cannot
 * parse the nested fallback `var()` for an opacity modifier, so `bg-chlorofil-success/10` would
 * generate no rule. `borderColor.DEFAULT` is what preflight gives every element (shadcn's
 * `* { @apply border-border }`); `fontFamily.sans` is the DS §1.3 stack, applied by preflight.
 *
 * @type {import('tailwindcss').Config}
 */
const chlorofilPreset = {
  darkMode: ["class"],
  content: chlorofilContent,
  theme: {
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        chlorofil: {
          desktop: "hsl(var(--chlorofil-desktop, var(--background)) / <alpha-value>)",
          success: "hsl(var(--chlorofil-success, var(--muted-foreground)) / <alpha-value>)",
          warning: "hsl(var(--chlorofil-warning, var(--muted-foreground)) / <alpha-value>)",
          info: "hsl(var(--chlorofil-info, var(--muted-foreground)) / <alpha-value>)",
        },
      },
      borderRadius: {
        xl: "calc(var(--radius) + 4px)",
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      borderColor: {
        DEFAULT: "hsl(var(--border))",
      },
      fontFamily: {
        sans: [
          "var(--chlorofil-font-sans, ui-sans-serif)",
          "system-ui",
          "-apple-system",
          '"Segoe UI"',
          "Roboto",
          '"Helvetica Neue"',
          "Arial",
          "sans-serif",
        ],
        mono: [
          "var(--chlorofil-font-mono, ui-monospace)",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          '"Liberation Mono"',
          '"Courier New"',
          "monospace",
        ],
      },
      transitionTimingFunction: {
        "out-expo": OUT_EXPO,
      },
      transitionDuration: {
        DEFAULT: scaled(150),
        enter: scaled(150),
        state: scaled(220),
      },
      keyframes: {
        "chlorofil-zoom-in": { from: { opacity: "0", transform: "scale(0.96)" } },
        "chlorofil-zoom-out": { from: { opacity: "0", transform: "scale(1.04)" } },
        "chlorofil-fade-in": { from: { opacity: "0" } },
      },
      animation: {
        "zoom-in": `chlorofil-zoom-in ${TRANSITION_STATE}`,
        "zoom-out": `chlorofil-zoom-out ${TRANSITION_STATE}`,
        "fade-in": `chlorofil-fade-in ${TRANSITION_STATE}`,
      },
    },
  },
  plugins: formsPlugin(),
};

export default chlorofilPreset;
