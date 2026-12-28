/**
 * `IconRef` resolution for the React shell (spec 02-card-types §2.1): any lucide name (the icons
 * the shell already bundles at once, any other loaded on first use through lucide-react's
 * `dynamicIconImports`, one chunk per icon, so the main chunk does not grow), or inline SVG markup
 * reduced to drawing elements and attributes before it is rendered.
 */
import { createElement, forwardRef, useEffect, useState } from "react";
import {
  AppWindow,
  Archive,
  ArrowDown,
  ArrowUp,
  BellRing,
  Bug,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  CloudOff,
  Copy,
  Download,
  Ellipsis,
  EllipsisVertical,
  Eye,
  EyeOff,
  FileQuestion,
  FileText,
  FileWarning,
  FlaskConical,
  Folder,
  Hash,
  History,
  Keyboard,
  LayoutGrid,
  LayoutTemplate,
  Link,
  Link2,
  ListTree,
  type LucideIcon,
  type LucideProps,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  Move,
  PanelBottom,
  PanelBottomClose,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  PanelRightClose,
  Paperclip,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Scaling,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  SquareTerminal,
  StickyNote,
  Sun,
  Trash2,
  TriangleAlert,
  Undo2,
  Upload,
} from "lucide-react";
import type { IconRef } from "@/core";
import { sanitizeSvg, SVG_NS } from "@/shell-common/svg";

/**
 * Every lucide icon the shell already bundles (its chrome and the built-in types), drawn at once;
 * any other name loads by name.
 */
const NAMED: Readonly<Record<string, LucideIcon>> = {
  "app-window": AppWindow,
  archive: Archive,
  "arrow-down": ArrowDown,
  "arrow-up": ArrowUp,
  "bell-ring": BellRing,
  bug: Bug,
  check: Check,
  "chevron-down": ChevronDown,
  "chevron-right": ChevronRight,
  "chevrons-up-down": ChevronsUpDown,
  "cloud-off": CloudOff,
  copy: Copy,
  download: Download,
  ellipsis: Ellipsis,
  "ellipsis-vertical": EllipsisVertical,
  eye: Eye,
  "eye-off": EyeOff,
  "file-question": FileQuestion,
  "file-text": FileText,
  "file-warning": FileWarning,
  "flask-conical": FlaskConical,
  folder: Folder,
  hash: Hash,
  history: History,
  keyboard: Keyboard,
  "layout-grid": LayoutGrid,
  "layout-template": LayoutTemplate,
  link: Link,
  "link-2": Link2,
  "list-tree": ListTree,
  "maximize-2": Maximize2,
  "minimize-2": Minimize2,
  monitor: Monitor,
  moon: Moon,
  move: Move,
  "panel-bottom": PanelBottom,
  "panel-bottom-close": PanelBottomClose,
  "panel-left-close": PanelLeftClose,
  "panel-left-open": PanelLeftOpen,
  "panel-right": PanelRight,
  "panel-right-close": PanelRightClose,
  paperclip: Paperclip,
  pencil: Pencil,
  pin: Pin,
  "pin-off": PinOff,
  plus: Plus,
  "refresh-cw": RefreshCw,
  scaling: Scaling,
  search: Search,
  settings: Settings,
  "share-2": Share2,
  "shield-check": ShieldCheck,
  sparkles: Sparkles,
  "square-terminal": SquareTerminal,
  "sticky-note": StickyNote,
  sun: Sun,
  "trash-2": Trash2,
  "triangle-alert": TriangleAlert,
  "undo-2": Undo2,
  upload: Upload,
};

const UNKNOWN_ICON: LucideIcon = FileQuestion;

const svgIcons = new Map<string, LucideIcon>();

/** A lucide-compatible component drawing sanitised markup on the 24×24 lucide frame. */
function svgIcon(markup: string): LucideIcon {
  let icon = svgIcons.get(markup);
  if (icon) return icon;
  const inner = sanitizeSvg(markup);
  icon = forwardRef<SVGSVGElement, Omit<LucideProps, "ref">>(function SvgIcon(
    {
      size = 24,
      color = "currentColor",
      strokeWidth = 2,
      className,
      children,
      absoluteStrokeWidth,
      ...rest
    },
    ref,
  ) {
    return createElement("svg", {
      ...rest,
      ref,
      xmlns: SVG_NS,
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: color,
      strokeWidth,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      className,
      dangerouslySetInnerHTML: { __html: inner },
    });
  });
  svgIcons.set(markup, icon);
  return icon;
}

type IconImports = Readonly<Record<string, () => Promise<{ default: LucideIcon }>>>;

let iconImports: Promise<IconImports> | undefined;
const loadedIcons = new Map<string, LucideIcon>();

/**
 * The lucide icon `name` (kebab-case), loaded once: the name map is a lazy chunk itself; a name
 * lucide does not have is `UNKNOWN_ICON`. A failed load (the map's or the icon's chunk) resolves
 * undefined and is not kept, so the next request tries again.
 */
function loadIcon(name: string): Promise<LucideIcon | undefined> {
  iconImports ??= import("lucide-react/dynamicIconImports").then(
    (m): IconImports => m.default,
    (error: unknown) => {
      iconImports = undefined;
      throw error;
    },
  );
  return iconImports
    .then((map) => (Object.hasOwn(map, name) ? map[name]?.().then((m) => m.default) : undefined))
    .then(
      (icon) => {
        const found = icon ?? UNKNOWN_ICON;
        loadedIcons.set(name, found);
        return found;
      },
      () => undefined,
    );
}

const namedIcons = new Map<string, LucideIcon>();

/** A lucide-compatible component for icon `name`: `UNKNOWN_ICON` until the icon has loaded. */
function namedIcon(name: string): LucideIcon {
  let icon = namedIcons.get(name);
  if (icon) return icon;
  icon = forwardRef<SVGSVGElement, Omit<LucideProps, "ref">>(function NamedIcon(props, ref) {
    const [loaded, setLoaded] = useState(() => loadedIcons.get(name));
    useEffect(() => {
      if (loaded) return;
      let live = true;
      void loadIcon(name).then((next) => {
        if (live && next) setLoaded(() => next);
      });
      return () => {
        live = false;
      };
    }, [loaded]);
    return createElement(loaded ?? UNKNOWN_ICON, { ...props, ref });
  });
  namedIcons.set(name, icon);
  return icon;
}

/** The component for an `IconRef`. */
export function resolveIcon(ref: IconRef): LucideIcon {
  if ("svg" in ref) return svgIcon(ref.svg);
  return (Object.hasOwn(NAMED, ref.name) ? NAMED[ref.name] : undefined) ?? namedIcon(ref.name);
}
