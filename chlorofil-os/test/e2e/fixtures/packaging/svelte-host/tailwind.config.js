import chlorofilPreset, { chlorofilContent } from "@chlorofil-os/svelte/tailwind-preset";

/**
 * The `chlorofil` preset holds the theme contract; `content` is the host's own files plus the
 * package's built files (`chlorofilContent`), whose classes the shell draws with.
 *
 * @type {import('tailwindcss').Config}
 */
export default {
  presets: [chlorofilPreset],
  content: ["./index.html", "./src/**/*.{ts,svelte}", ...chlorofilContent],
};
