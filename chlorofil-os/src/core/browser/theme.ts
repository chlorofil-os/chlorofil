/**
 * Applies `ui.theme` to the document (spec 05-shell §6.3): the class `dark` on `<html>` selects the
 * dark token block. Before first paint an inline script in index.html does the same from the stored
 * workspace, or with more than one workspace from the device prefs on `chlorofil:device` (decision
 * 106; it cannot import this module), reading `prefers-color-scheme` for `system`; from boot on
 * this subscriber owns the class, so a stored theme the app discarded (invalid workspace) is
 * corrected here. `followSystemTheme` keeps the store's `systemTheme` equal to the device's colour
 * scheme, live, so `system` follows it without a reload.
 */
import type { ThemeMode } from "../model";
import { selectThemeMode } from "../selectors";
import { watch } from "../store";
import type { WorkspaceStore } from "../workspace";

export const DARK_CLASS = "dark";

/** The media query whose match is the device's dark colour scheme. */
export const DARK_SCHEME_QUERY = "(prefers-color-scheme: dark)";

export interface ThemeSyncOptions {
  /**
   * A class the shell's styles give "no transitions inside" (the reference shell: a Tailwind
   * arbitrary variant). It is on `root` for the one frame a theme change takes, so colour
   * transitions do not fade every control from one theme to the other.
   */
  readonly quietClass?: string;
}

/**
 * Sets the store's `systemTheme` (`setSystemTheme`, store-only) from `prefers-color-scheme` now
 * and on every change. Without `matchMedia` it does nothing (`system` resolves to `dark`). Returns
 * a disposer.
 */
export function followSystemTheme(store: WorkspaceStore): () => void {
  if (typeof matchMedia !== "function") return () => undefined;
  const query = matchMedia(DARK_SCHEME_QUERY);
  const read = (): ThemeMode => (query.matches ? "dark" : "light");
  const update = () => store.dispatch({ type: "setSystemTheme", mode: read() });
  update();
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
}

/**
 * Keeps `root`'s `dark` class equal to the theme in effect (`selectThemeMode`), now and on every
 * change, the device's colour scheme followed (`followSystemTheme`). Returns a disposer.
 */
export function createThemeSync(
  store: WorkspaceStore,
  root: HTMLElement = document.documentElement,
  { quietClass }: ThemeSyncOptions = {},
): () => void {
  let frame = 0;
  const apply = (mode: ThemeMode) => {
    root.classList.toggle(DARK_CLASS, mode === "dark");
  };
  const change = (mode: ThemeMode) => {
    if (!quietClass) {
      apply(mode);
      return;
    }
    cancelAnimationFrame(frame);
    root.classList.add(quietClass);
    apply(mode);
    void root.offsetWidth;
    frame = requestAnimationFrame(() => root.classList.remove(quietClass));
  };
  const unfollow = followSystemTheme(store);
  apply(selectThemeMode(store.getState()));
  const stop = watch(store, selectThemeMode, change);
  return () => {
    stop();
    unfollow();
    cancelAnimationFrame(frame);
    if (quietClass) root.classList.remove(quietClass);
  };
}
