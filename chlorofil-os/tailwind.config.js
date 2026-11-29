import chlorofilPreset from "./tailwind.preset.js";

/**
 * Everything themable lives in the `chlorofil` preset (spec 05-shell §9); this config adds only the
 * app's own `content`.
 *
 * @type {import('tailwindcss').Config}
 */
export default {
  presets: [chlorofilPreset],
  content: ["./index.html", "./src/**/*.{ts,tsx,vue,svelte}", "./test/e2e/fixtures/host/**/*.{html,ts}"],
};
