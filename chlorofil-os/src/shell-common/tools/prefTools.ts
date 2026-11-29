/**
 * Preference tools (spec 07-commands §5, spec 05-shell §1.2, §6.2, §6.3, DS §3.9): layout, theme,
 * single-key shortcuts on or off, debug modes on or off (decision 216), and dismissing a card's
 * recommended actions; kept in `ui` state.
 */
import type { CommandRegistry } from "@/core/commandTypes";
import { DEBUG_MODES, type LayoutOptions } from "@/core/model";
import { refuse } from "@/core/refusal";
import { selectShellLayout } from "@/core/selectors";
import { CARD_ID, cardExists, IDEMPOTENT } from "@/core/tools/common";

/** Registers the tools; returns their unregister functions. */
export function registerPrefTools(
  registry: CommandRegistry,
  layout: LayoutOptions,
): (() => void)[] {
  return [
    registry.register({
      name: "ui.layout.set",
      title: "Set layout",
      description:
        "Switches the shell layout: 'cards' (the card fills the screen, navigation panel over it) or 'classic' (top bar and a docked panel).",
      inputSchema: {
        type: "object",
        properties: { layout: { enum: ["cards", "classic"] } },
        required: ["layout"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui", "assistant"],
      sync: true,
      canCall: () =>
        layout.userCanChange ? true : refuse("layoutFixed", "The layout is fixed by this app"),
      /** A layout already in effect is not dispatched again, so the panel keeps its state. */
      handler: (args, env) => {
        if (selectShellLayout(env.state, layout) !== args.layout) {
          env.dispatch({ type: "setShellLayout", layout: args.layout });
        }
        return { layout: args.layout };
      },
      _meta: { "chlorofil/action": "setShellLayout", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.theme.set",
      title: "Set theme",
      description:
        "Switches the colour theme: 'dark' (the default), 'light', or 'system' (follows the device's colour scheme).",
      inputSchema: {
        type: "object",
        properties: { mode: { enum: ["dark", "light", "system"] } },
        required: ["mode"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui", "assistant"],
      sync: true,
      /** The theme already in effect is a success that changes nothing (no theme-change event). */
      handler: ({ mode }, env) => {
        env.dispatch({ type: "setTheme", theme: mode });
        return { mode };
      },
      _meta: { "chlorofil/action": "setTheme", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.singleKeys.set",
      title: "Single-key shortcuts",
      description:
        "Turns the single-character keyboard shortcuts (? for the keyboard shortcuts card) on or off on this device.",
      inputSchema: {
        type: "object",
        properties: { on: { type: "boolean" } },
        required: ["on"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      handler: ({ on }, env) => {
        env.dispatch({ type: "setSingleKeys", on });
        return { on };
      },
      _meta: { "chlorofil/action": "setSingleKeys", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.debug.set",
      title: "Debug mode",
      description:
        "Turns a debug mode on or off on this device: 'grid' draws the tile grid overlay (column tracks, gaps and the width no column fills).",
      inputSchema: {
        type: "object",
        properties: { mode: { enum: [...DEBUG_MODES] }, on: { type: "boolean" } },
        required: ["mode", "on"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      handler: ({ mode, on }, env) => {
        env.dispatch({ type: "setDebugMode", mode, on });
        return { mode, on };
      },
      _meta: { "chlorofil/action": "setDebugMode", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.actions.dismiss",
      title: "Dismiss suggestions",
      description: "Hides the recommended-actions strip of a card's full view on this device.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID },
        required: ["cardId"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      canCall: ({ cardId }, { state }) => cardExists(state, cardId),
      handler: ({ cardId }, env) => {
        env.dispatch({ type: "dismissActions", id: cardId });
        return { id: cardId };
      },
      _meta: { "chlorofil/action": "dismissActions", "chlorofil/clientOnly": true },
    }),
  ];
}
