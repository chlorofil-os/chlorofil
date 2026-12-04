/**
 * The framework-free half of a shell's public mount (spec 09-architecture §5, §5.1, decision 175),
 * shared by `mountChlorofil` (React, mount.tsx) and the native shells' mounts (decision 222): the
 * type registration and root check, the boot, the page holds and their leave guard, the mount
 * element's custom properties (motion scale, tile geometry, scrollbar width), the debug modes, the
 * assistant source with its dev stub override, the `ChlorofilMount` handle and, in dev builds,
 * `window.__chlorofil`. The shell renders on top of it and hands over its own teardown.
 */
import {
  type CommandRegistry,
  createPageHolds,
  createValue,
  NO_HOLD,
  type PageHold,
  type PageHolds,
  registerCardType,
  registerFunction,
  setFunctionPolicy,
  tileConfigOf,
  type WorkspaceStore,
} from "@/core";
import type { AssistantOptions, AssistantSource, ModelProvider } from "@/core/assistant/provider";
import type { AppHostOptions } from "@/core/browser/appBridge";
import { assistantSourceOptions } from "./assistantOffer";
import { type Boot, type BootOptions, createBoot, rootTypeProblem, whenReady } from "./boot";
import { followDebugModes } from "./debugOverlay";
import { applyMotionScale } from "./motion";
import { guardUnload } from "./pageHold";
import { applyScrollbarWidth } from "./scrollbar";
import type { ShellOptions } from "./strings";
import { applyTileGeometry } from "./tiles";

/**
 * Everything a developer sets on the mount: the boot options, the shell options, the app host's
 * `sandboxOrigin` (spec 02-card-types §5.3) and `assistant` (spec 08-assistant §5): `false` for
 * none, the app's own `{ provider }`, or `{ endpoint }` serving the contract's assistant operation;
 * absent with a `backend`, the HTTP provider on the backend once it advertises
 * `features.assistant`. While no provider resolves (and no dev stub is set) the shell does not
 * offer the assistant: no menu or top-bar item, no palette command, no Plus entry (plan decision
 * 116). The shell options include `onError`, told of every view failure and a failed boot (spec
 * 09-architecture §5).
 */
export type MountOptions = BootOptions &
  ShellOptions &
  AppHostOptions & { readonly assistant?: AssistantOptions };

/**
 * What a shell's mount returns (spec 09-architecture §5.1, decision 175), named as
 * `<chlorofil-workspace>`'s members: `store` and `commands` are the booted workspace's store and
 * command registry (undefined until the boot resolves, and after `unmount`), `ready` resolves once
 * the boot has attached its persistence loop and the caller's role on the root is known, at once
 * without access control (decision 267: from then on an application's own writes, such as an
 * idempotent seed of a backend workspace, are saved and checked against a known role; it never
 * rejects: a failed boot goes to `onError` and Try again can still boot; after `unmount` it no
 * longer resolves), `focusCard(id)` calls `workspace.nav.focus` as caller `ui`, `hold(reason)`
 * holds the page (spec 05-shell §1.5, decision 195: the shell shows `reason` and asks the browser
 * to confirm leaving until it is released; a no-op hold after `unmount`), `unmount()` removes the
 * shell and releases every hold.
 */
export interface ChlorofilMount {
  readonly store: WorkspaceStore | undefined;
  readonly commands: CommandRegistry | undefined;
  readonly ready: Promise<void>;
  focusCard(id: string): void;
  hold(reason: string): PageHold;
  unmount(): void;
}

/** What a shell renders with, and the handle its mount returns. */
export interface MountRuntime {
  readonly handle: ChlorofilMount;
  /** Boots once (`createBoot`); the same promise on every call while it succeeds. */
  readonly boot: () => Promise<Boot>;
  /** Where assistant cards get their model provider (spec 08-assistant §5), the dev stub first. */
  readonly assistant: AssistantSource;
  /** The mount's page holds (spec 05-shell §1.5). */
  readonly holds: PageHolds;
}

/** What the shell gives the runtime. */
export interface MountShell {
  /** Registers the shell's built-in types for these options; returns their removal. */
  readonly registerTypes: (options: BootOptions) => () => void;
  /** Removes the rendered shell; called once, by `unmount()`, before the boot is disposed. */
  readonly unrender: () => void;
}

/**
 * Registers the types (`unmount()` removes them again), checks the root type (throws when it is not
 * registered: the mount fails), and prepares the boot without starting it; a given `motionScale`
 * goes on `element` as `--chlorofil-motion-scale` (decision 207), the `tiles` option's geometry as
 * `--chlorofil-tile-column`, `-row` and `-gap` (decision 212; `tiles` also reaches the boot, whose
 * `workspace.card.setTile` enforces it), the thin scrollbar's width as `--chlorofil-scrollbar`
 * (scrollbar.ts). The first boot that resolves starts the handle's `ready` (`whenReady`).
 * `unmount()` (idempotent) also stops the hourly trash purge and the persistence loop of the boot
 * that resolved (never starting a boot itself; one still loading stops when it resolves). The mount
 * guards the page while it holds (`guardUnload`). In dev builds the booted registry is
 * `window.__chlorofil.registry`, the handle `window.__chlorofil.mount`, and
 * `window.__chlorofil.assistant.useStub(script)` sets the assistant's scripted provider
 * (core/browser/providers/stub.ts, not in production builds).
 */
export function createMountRuntime(
  element: HTMLElement,
  options: MountOptions,
  shell: MountShell,
): MountRuntime {
  const {
    layout: _layout,
    chrome: _chrome,
    strings: _strings,
    sandboxOrigin: _sandboxOrigin,
    onError: _onError,
    motionScale,
    locale: _locale,
    assistant: _assistant,
    ...bootOptions
  } = options;
  const override = import.meta.env.DEV ? createValue<ModelProvider | null>(null) : undefined;
  let booted: Boot | undefined;
  const optionsOf = assistantSourceOptions(
    options,
    () => booted?.workspaces?.root.getState().active,
  );
  const assistant: AssistantSource = {
    get options() {
      return optionsOf();
    },
    override,
  };
  const unregisterTypes = shell.registerTypes(bootOptions);
  const problem = rootTypeProblem(bootOptions);
  if (problem) {
    unregisterTypes();
    throw new Error(problem);
  }
  const bootOnce = createBoot(bootOptions);
  let unmounted = false;
  const holds = createPageHolds();
  const taken = new Set<PageHold>();
  const stopGuard = guardUnload(holds);
  let stopDebug: (() => void) | undefined;
  let markReady = (): void => undefined;
  const ready = new Promise<void>((resolve) => {
    markReady = resolve;
  });
  let readying = false;
  const boot = () =>
    bootOnce().then((loaded) => {
      booted = loaded;
      if (unmounted) {
        loaded.dispose();
        return loaded;
      }
      stopDebug ??= followDebugModes(loaded.store, element, element.ownerDocument.body);
      if (!readying) {
        readying = true;
        void whenReady(loaded.store).then(() => {
          if (!unmounted) markReady();
        });
      }
      return loaded;
    });
  const clearMotion = applyMotionScale(element, motionScale);
  const clearTiles = applyTileGeometry(element, tileConfigOf(bootOptions.tiles));
  const clearScrollbar = applyScrollbarWidth(element);
  const handle: ChlorofilMount = {
    get store() {
      return unmounted ? undefined : booted?.store;
    },
    get commands() {
      return unmounted ? undefined : booted?.registry;
    },
    ready,
    focusCard(id) {
      if (!unmounted) void booted?.registry.callTool("workspace.nav.focus", { cardId: id }, "ui");
    },
    hold(reason) {
      if (unmounted) return NO_HOLD;
      const inner = holds.hold(reason);
      const hold: PageHold = {
        release: () => {
          if (taken.delete(hold)) inner.release();
        },
      };
      taken.add(hold);
      return hold;
    },
    unmount() {
      if (unmounted) return;
      unmounted = true;
      for (const hold of [...taken]) hold.release();
      stopGuard();
      shell.unrender();
      clearMotion();
      clearTiles();
      clearScrollbar();
      stopDebug?.();
      booted?.dispose();
      unregisterTypes();
    },
  };
  if (import.meta.env.DEV) {
    Promise.all([boot(), import("@/core/browser/providers/stub")]).then(
      ([{ registry, workspaces }, { createStubProvider }]) => {
        window.__chlorofil = {
          registry,
          ...(workspaces ? { workspaces: workspaces.root } : {}),
          registerCardType,
          registerFunction,
          setFunctionPolicy,
          mount: handle,
          assistant: {
            useStub: (script) => {
              const stub = createStubProvider(script);
              override?.set(stub);
              return stub;
            },
            clearStub: () => override?.set(null),
          },
        };
      },
      () => undefined,
    );
  }
  return { handle, boot, assistant, holds };
}
