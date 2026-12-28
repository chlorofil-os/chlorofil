/** The device prefs (decision 106) and the actions that change them. */
import {
  clampDockHeight,
  clampDockWidth,
  clampPanelWidth,
  DEBUG_MODES,
  type DebugMode,
  type PanelSection,
  type ShellLayout,
  type ThemeMode,
  type ThemePreference,
  type UiState,
} from "./model";
import type { WorkspaceAction } from "./workspace";

/**
 * The preferences of this device, kept across a switch (decision 106; `chlorofil:device`), and
 * `systemTheme`, the device's colour scheme (store-only, never saved: `saveDevicePrefs` drops it),
 * which `withDevice` sets on every slice as `WorkspaceState.systemTheme`.
 */
export interface DevicePrefs {
  readonly theme?: ThemePreference;
  readonly systemTheme?: ThemeMode;
  readonly shellLayout?: ShellLayout;
  readonly panelVisible?: boolean;
  readonly panelWidth?: number;
  readonly collapsedSections?: readonly PanelSection[];
  readonly dockWidth?: number;
  readonly dockHeight?: number;
  readonly singleKeys?: false;
  readonly debugModes?: readonly DebugMode[];
  readonly toolApprovals?: readonly string[];
}

/**
 * `list` with `item` in it or not, as `order` sorts it; undefined when none is left; the same
 * array when nothing changed.
 */
function toggled<T>(
  list: readonly T[] | undefined,
  item: T,
  on: boolean,
  order: (items: readonly T[]) => readonly T[],
): readonly T[] | undefined {
  if ((list?.includes(item) ?? false) === on) return list;
  const others = (list ?? []).filter((other) => other !== item);
  const next = order(on ? [...others, item] : others);
  return next.length > 0 ? next : undefined;
}

/** `modes` with `mode` turned on or off, in `DEBUG_MODES` order (decision 216). */
export const withDebugMode = (
  modes: readonly DebugMode[] | undefined,
  mode: DebugMode,
  on: boolean,
) => toggled(modes, mode, on, (wanted) => DEBUG_MODES.filter((m) => wanted.includes(m)));

/** `approvals` with `key` added or removed, sorted (decision 265). */
export const withToolApproval = (
  approvals: readonly string[] | undefined,
  key: string,
  allowed: boolean,
) => toggled(approvals, key, allowed, (keys) => [...new Set(keys)].sort());

/**
 * A device-pref action's new `device`; the same object when it changes nothing or is not one. The
 * prefs may be a workspace's `ui`, which holds the same fields.
 */
export function deviceReducer(device: UiState, action: WorkspaceAction): UiState;
export function deviceReducer(device: DevicePrefs, action: WorkspaceAction): DevicePrefs;
export function deviceReducer(device: DevicePrefs, action: WorkspaceAction): DevicePrefs {
  switch (action.type) {
    case "setTheme":
      return device.theme === action.theme ? device : { ...device, theme: action.theme };
    case "setShellLayout": {
      if (device.shellLayout === action.layout && device.panelVisible === undefined) return device;
      const { panelVisible: _reset, ...rest } = device;
      return { ...rest, shellLayout: action.layout };
    }
    case "togglePanel":
      return device.panelVisible === action.open
        ? device
        : { ...device, panelVisible: action.open };
    case "setSectionCollapsed": {
      const current = device.collapsedSections ?? [];
      if (current.includes(action.section) === action.collapsed) return device;
      const others = current.filter((section) => section !== action.section);
      return {
        ...device,
        collapsedSections: action.collapsed ? [...others, action.section] : others,
      };
    }
    case "setDockWidth": {
      const dockWidth = clampDockWidth(action.width);
      return device.dockWidth === dockWidth ? device : { ...device, dockWidth };
    }
    case "setDockHeight": {
      const dockHeight = clampDockHeight(action.height);
      return device.dockHeight === dockHeight ? device : { ...device, dockHeight };
    }
    case "setPanelWidth": {
      const panelWidth = clampPanelWidth(action.width);
      return device.panelWidth === panelWidth ? device : { ...device, panelWidth };
    }
    case "setSystemTheme": {
      if ((device.systemTheme ?? "dark") === action.mode) return device;
      const { systemTheme: _, ...rest } = device;
      return action.mode === "dark" ? rest : { ...rest, systemTheme: action.mode };
    }
    case "setSingleKeys": {
      if ((device.singleKeys !== false) === action.on) return device;
      const { singleKeys: _off, ...rest } = device;
      return action.on ? rest : { ...rest, singleKeys: false };
    }
    case "setDebugMode": {
      const debugModes = withDebugMode(device.debugModes, action.mode, action.on);
      if (debugModes === device.debugModes) return device;
      const { debugModes: _modes, ...rest } = device;
      return debugModes ? { ...rest, debugModes } : rest;
    }
    case "setToolApproval": {
      const toolApprovals = withToolApproval(device.toolApprovals, action.key, action.allowed);
      if (toolApprovals === device.toolApprovals) return device;
      const { toolApprovals: _approvals, ...rest } = device;
      return toolApprovals ? { ...rest, toolApprovals } : rest;
    }
    default:
      return device;
  }
}

const DEVICE_ACTIONS = [
  "setTheme",
  "setSystemTheme",
  "setShellLayout",
  "togglePanel",
  "setSectionCollapsed",
  "setDockWidth",
  "setDockHeight",
  "setPanelWidth",
  "setSingleKeys",
  "setDebugMode",
  "setToolApproval",
] as const;

export type DeviceAction = Extract<
  WorkspaceAction,
  { readonly type: (typeof DEVICE_ACTIONS)[number] }
>;

const DEVICE_ACTION_SET: ReadonlySet<string> = new Set(DEVICE_ACTIONS);

/** Whether `action` targets device preferences rather than a workspace slice (decision 106). */
export const isDeviceAction = (action: WorkspaceAction): boolean =>
  DEVICE_ACTION_SET.has(action.type);
