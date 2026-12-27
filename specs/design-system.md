# ChloroFilOS Design System

> Handoff spec for designers. Behaviour lives in [spec/](spec/00-overview.md); this document
> holds the visual tokens, component anatomy and patterns. Every token and component below has a
> 1:1 implementation target in [chlorofil-os/](../chlorofil-os/).

---

## 0. Premise

A workspace is a tree of **Cards** ([01-model](spec/01-model.md)). One card, the focus, fills the **stage**;
its children show as **thumbnails** in the stage grid, their children as **icons** inside those
thumbnails. Size is derived from depth relative to the focus, never stored ([02-card-types §1](spec/02-card-types.md)):

1. **Icon** — smallest; a cell in a thumbnail's body.
2. **Thumbnail** — preview tile in the stage grid.
3. **Full** — the stage card (or the docked card beside it, [05-shell §1.4](spec/05-shell.md)).

Moving between sizes is navigation: Open zooms in; Zoom out, Escape and the breadcrumb zoom out
([05-shell §2.1–§2.2, §2.4](spec/05-shell.md)). Hierarchy is surfaced by the **breadcrumb**, the **navigation
panel** ([05-shell §2.3](spec/05-shell.md)) and the **card number** (`1`, `1.1`, `1.2.3` …, display only).

Every container Card declares its own **empty-state copy** and **recommended actions** for when it
has no children — there is no global "create card" surface.

Shell layout ([05-shell §1.2](spec/05-shell.md)): `cards` (default; the stage card fills the viewport, breadcrumb
and panel toggle in its title bar, panel as a card beside it or an overlay) or `classic` (top bar,
sidebar panel).

---

## 1. Foundations

### 1.1 Color — Primitives

Source palette (Tailwind slate, indigo and the tone hues). Semantic tokens (§1.2) consume these.
**Components must not reference primitives directly.**

| Name        | Hex       |
| ----------- | --------- |
| white       | `#ffffff` |
| slate-50    | `#f8fafc` |
| slate-100   | `#f1f5f9` |
| slate-200   | `#e2e8f0` |
| slate-300   | `#cbd5e1` |
| slate-400   | `#94a3b8` |
| slate-500   | `#64748b` |
| slate-600   | `#475569` |
| slate-700   | `#334155` |
| slate-800   | `#1e293b` |
| slate-900   | `#0f172a` |
| slate-950   | `#020617` |
| indigo-300  | `#a5b4fc` |
| indigo-600  | `#4f46e5` |
| red-400     | `#f87171` |
| red-600     | `#dc2626` |
| green-400   | `#4ade80` |
| green-700   | `#15803d` |
| amber-400   | `#fbbf24` |
| amber-700   | `#b45309` |
| sky-400     | `#38bdf8` |
| sky-700     | `#0369a1` |

### 1.2 Color — Semantic Tokens

The code's token contract is shadcn/ui's ([05-shell §8–§9](spec/05-shell.md), plan decision 64). Each DS
token below is the CSS variable in the "Code token" column, in HSL-channel form
(`--card: 0 0% 100%`, used as `hsl(var(--card))`), defined in `chlorofil-os/src/index.css` (`:root`
light, `.dark` dark). The values are the default theme's; a developer theme may replace them.
Where §2–§3 name a DS token, the code uses its code token (e.g. DS `accent` → `primary`).

| DS token                       | Code token ([05-shell §8](spec/05-shell.md))                                 | Light value                     | Dark value                      | Usage                                        |
| ------------------------------ | ---------------------------------------------------------------------------- | ------------------------------- | ------------------------------- | -------------------------------------------- |
| `desktop`                      | `--chlorofil-desktop` (fallback `--background`)                              | slate-100                       | slate-900                       | Stage body behind tiles                      |
| (page background)              | `--background`                                                               | slate-50                        | slate-900                       | Page behind the shell                        |
| `foreground`                   | `--foreground`                                                               | slate-900                       | slate-50                        | Primary text                                 |
| `card`                         | `--card`, `--popover`                                                        | white                           | slate-800                       | Card surface fill; menus, dialogs, toasts    |
| `card-foreground`              | `--card-foreground`, `--popover-foreground`                                  | slate-900                       | slate-50                        | Text on card surface                         |
| `muted`                        | `--muted`, `--secondary`, `--accent`                                         | slate-100                       | slate-700                       | Hover surface, icon box, badges               |
| `muted-foreground`             | `--muted-foreground`                                                         | slate-500                       | slate-400                       | Secondary text, idle icon color              |
| `border`                       | `--border`                                                                   | slate-200                       | `217.2 32.6% 22%` (between slate-800 and slate-700) | Default 1px borders                          |
| `border-strong`                | `--input`                                                                    | slate-300                       | slate-600                       | Control borders, scrollbar thumb             |
| `accent`                       | `--primary`, `--ring`                                                        | indigo-600                      | indigo-300                      | Brand fill, focus ring, current crumb, links |
| `accent-foreground`            | `--primary-foreground`                                                       | white                           | slate-900                       | Text on accent fills                         |
| `danger`                       | `--destructive`                                                              | red-600                         | red-400                         | Delete, broken link, error toast             |
| (text on `danger`)             | `--destructive-foreground`                                                   | white                           | slate-950                       | Text on destructive fills                    |
| `success` / `warning` / `info` | `--chlorofil-success` / `-warning` / `-info` (fallback `--muted-foreground`) | green-700 / amber-700 / sky-700 | green-400 / amber-400 / sky-400 | Status tones ([02-card-types §2.1](spec/02-card-types.md)), toast edges        |
| `overlay`                      | — (`bg-black/50`, shadcn practice)                                           | black @50%                      | black @50%                      | Modal backdrop, panel scrim                  |

Name clash to remember: shadcn's `--accent` is a subtle hover surface (DS `muted`), not the brand
colour; the brand colour is `--primary`.

**States** (decision 183): hover is `accent` (`bg-accent`); selected and current (the current tree
row, a selected layout row or tile, a drop target) are `primary` at 10% (`bg-primary/10`), or, where
the tint sits on the `desktop` background, the same tint mixed opaque into `card`
(`color-mix(in oklch, hsl(var(--card)), hsl(var(--primary)) 10%)`); a selected or current element
deepens to 15% on hover. Hover and selected never share
a colour, and in dark `border` stays distinct from `accent`, so a hovered bordered element keeps its
edge. Tile headers and list dividers draw `border` at 60%.

**Rule:** a primitive (e.g. `slate-200`) instead of a semantic token (e.g. `border`) is a
design-system bug. Reject in review. In code, every colour utility names a code token ([05-shell §9](spec/05-shell.md)).

**Exception:** vanilla-DOM views outside Tailwind's reach style their nodes with inline
`style.cssText` on the code tokens (`hsl(var(--…))`, [05-shell §8](spec/05-shell.md)): the iframe app host
(`core/browser/appHost.ts`, framework-free core), the sample plugin and the
dev probe (e2e fixtures, `test/e2e/fixtures/host/tally.ts`, `probe.ts`).

### 1.3 Typography

System font stack (the preset's `fontFamily.sans`), and Tailwind's mono stack (`fontFamily.mono`),
each led by an optional font token ([05-shell §8](spec/05-shell.md)):

```text
sans: var(--chlorofil-font-sans, ui-sans-serif), system-ui, -apple-system, "Segoe UI", Roboto,
      "Helvetica Neue", Arial, sans-serif
mono: var(--chlorofil-font-mono, ui-monospace), SFMono-Regular, Menlo, Monaco, Consolas,
      "Liberation Mono", "Courier New", monospace
```

Unset, both are the system stacks; a host sets `--chlorofil-font-sans: "Inter"` (or Geist) and loads
the font itself; the framework ships no font file.

Numbers (display numbers, rollup and lane counts, summary badges, the bell's count, calendar dates)
are the UI sans with tabular figures (`tabular-nums`), so digits line up; mono is for text that is
copied as is (the UUID, key caps).

| Role      | Size / Line / Weight | Tailwind                              | Use                                      |
| --------- | -------------------- | ------------------------------------- | ---------------------------------------- |
| Heading 1 | 24 / 32 / 600        | `text-2xl font-semibold`              | Stage title                              |
| Heading 2 | 18 / 28 / 600        | `text-lg font-semibold`               | Docked card title, section titles        |
| Body      | 14 / 20 / 400        | `text-sm`                             | Card body, default                       |
| Caption   | 12 / 16 / 400        | `text-xs`                             | Secondary lines, footnotes               |
| Micro     | 11 / 14 / 500        | `text-[11px] font-medium`             | Badges, crumbs                           |
| Count     | 10 / 16 / 600        | `text-[10px] font-semibold leading-4` | Notification bell's unread count (§2.11) |

Icon captions are Caption at 500 (`text-xs font-medium leading-tight`, §2.4.1).

### 1.4 Spacing

Tailwind 4px scale. **Do not introduce 5px / 10px / 15px gaps.**

| Token | px  | Common use                                              |
| ----- | --- | ------------------------------------------------------- |
| 0.5   | 2   | Badge vertical padding                                  |
| 1     | 4   | Tight clusters, `xs` IconButton padding                 |
| 1.5   | 6   | Icon cell gap, badge horizontal padding                 |
| 2     | 8   | Inline groups, tile bar gap and padding (y)             |
| 3     | 12  | Thumbnail bar padding (x), title-bar padding (y)        |
| 4     | 16  | Thumbnail body padding, stage title-bar padding (x)     |
| 6     | 24  | Stage body padding, stage grid gap, dialog padding      |

### 1.5 Radii

One code token, `--radius` (default `0.75rem`), as shadcn/ui; the utilities derive from it, so a
developer theme that changes `--radius` rescales every corner ([05-shell §8](spec/05-shell.md)).

| Token     | px (default) | Code utility                               | Used on                                         |
| --------- | ------------ | ------------------------------------------ | ----------------------------------------------- |
| `control` | 8            | `rounded-sm` = `calc(var(--radius) - 4px)` | IconButton, Button, menu items, tree rows       |
| `icon`    | 10           | `rounded-md` = `calc(var(--radius) - 2px)` | Icon-size glyph box, toasts, menus              |
| `card`    | 12           | `rounded-lg` = `var(--radius)`             | Thumbnail, stage card, icon cell, peeking panel |
| `modal`   | 16           | `rounded-xl` = `calc(var(--radius) + 4px)` | Dialogs and sheets                              |

Shortcut key caps use Tailwind's fixed `rounded` (4px); the NumberBadge chip (§2.7) is `rounded-md`.

### 1.6 Elevation (Shadows)

Shadows are not theme tokens (shadcn/ui has none); code uses Tailwind's default `shadow-*` scale,
and a developer changes it in the Tailwind config ([05-shell §9](spec/05-shell.md)).

| Token          | Code utility | CSS value (Tailwind 3 default)                                       | Used on                                                            |
| -------------- | ------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `card-resting` | `shadow-sm`  | `0 1px 2px 0 rgb(0 0 0 / 0.05)`                                      | Thumbnail, stage card at rest                                      |
| `card-hover`   | `shadow-md`  | `0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1)`   | Thumbnail on hover; peeking panel                                  |
| `modal`        | `shadow-2xl` | `0 25px 50px -12px rgb(0 0 0 / 0.25)`                                | Dialogs                                                            |
| `drag-preview` | `shadow-lg`  | `0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)` | Card while being dragged (§3.3); menus; toasts; docked card as an overlay |

Surfaces recede rather than lift where content should lead: the docked navigation panel sits on
`muted` at 40% with no shadow, below the stage card (`card`, `card-resting`); its overlay form is a
`popover` surface with `card-hover` (§2.5).

Keyboard focus on a framed surface (tiles, icon buttons, calendar items) is the 2px `ring` drawn 2px
outside its edge (`ring-offset-2`, the gap in the surface it sits on: `chlorofil-desktop` for tiles,
`card` inside a tile or layout), so it never merges with the border or a neighbour's hover fill;
rows keep the inset ring.

### 1.7 Motion

| Token              | Duration / Curve                                                 | Use                            |
| ------------------ | ---------------------------------------------------------------- | ------------------------------ |
| `transition-fast`  | `transition-colors` (Tailwind default, 150ms)                    | Hover bg/text, focus ring      |
| `transition-state` | 220ms `ease-out-expo` = `cubic-bezier(0.16, 1, 0.3, 1)` (preset `duration-state`, `ease-out-expo`) | Zoom ([02-card-types §1](spec/02-card-types.md)) |
| `transition-enter` | 150ms `ease-out` (preset `duration-enter`), opacity and transform from `@starting-style` and back to it | Overlays appearing and leaving |

Zoom is a view transition (decision 184) where the browser has `document.startViewTransition` and
motion is allowed: the clicked tile and the stage frame share `view-transition-name:
chlorofil-zoom`, so the tile morphs into the stage (the stage frame into the tile on zoom out) over
`transition-state`. Elsewhere the stage body animates scale + opacity over `transition-state`: the
preset's `animate-zoom-in` (from 96%), `animate-zoom-out` (from 104%). Honor
`prefers-reduced-motion`: no view transition, `animate-fade-in` (cross-fade only, no scale). Code:
shell-common `zoomTransition`, `zoomMotion` ([02-card-types §1 "Motion"](spec/02-card-types.md)).

Overlays enter over `transition-enter` (decision 184), from their `@starting-style` values: menus
fade in from 95% scale, dialog panels and the quick switcher from 4px low (their `::backdrop` fades
in), toasts from 8px low, the overlay navigation panel from 8px to the left. Menus, dialogs and the
overlay panel leave the same way: the overlay itself closes at once (focus and inertness with
it), and a non-interactive copy fades back to those values (`data-closing`); opening an overlay
removes a copy still fading. Code: shell-common `menuMotion`, `dialogMotion`, `dialogBackdrop`,
`toastEnter`, `panelMotion` and `overlays.ts`; the transitions are `motion-safe:`, so under
`prefers-reduced-motion` overlays show and go at once. The tile toolbar's on-demand reveal (§2.4.2)
fades over `transition-fast`.

Card moves (decision 190, [05-shell §6.3](spec/05-shell.md)): when the cards a stage, dock, tile or
tree shows change in place, tiles, icon cells, layout items and tree rows that stay glide from
their old box to the new one over `transition-state` (a FLIP translate on the Web Animations API);
a new one fades in from opacity 0 and 96% scale over `transition-enter`; a leaving tile's inert
copy fades out to opacity 0 and 96% scale over `transition-enter` where the tile was (decision
197), other leaving elements go at once. Not on a zoom, the first render, the dragged tile's drop or under `prefers-reduced-motion`.
Code: shell-common `cardMotion.ts`.

Drag cancel (decision 193, [03-views §4](spec/03-views.md)): a card drag ending without a drop
snaps back: a copy of the tile in its drag-preview look (`--chlorofil-drag-opacity`, §3.3), in
the top layer, glides from where the drag image was onto the tile over `transition-state`; the
source keeps its drag-source fade until the copy lands, then fades in from the drag opacity over
`transition-enter`. None after a drop, under `prefers-reduced-motion`, or when the tile is hidden
or outside the viewport. After a spring zoom the stage first zooms back to the drag's origin
(decision 194), and the copy snaps once that zoom has finished. Code: shell-common
`dragReturn.ts`.

Motion scale (decision 207): every duration above is its token times `--chlorofil-motion-scale`
(default 1; 1.5 slower, 0.5 faster, 0 no motion, as `prefers-reduced-motion`). An app sets it from
CSS on any ancestor of the mount, or through the shell option `motionScale` (on the mount's
container; `<chlorofil-workspace>` also takes the `motion-scale` attribute, on its host). The
preset's `duration-state`, `duration-enter`, the default `transition-*` duration and the
`animate-zoom-*` / `animate-fade-in` animations are `calc(<token> * var(--chlorofil-motion-scale,
1))`; the JS-timed motion (the zoom's view transition, card moves and exits, the drag snap-back,
the overlays' exit copies and the timers that guard them) multiplies its base duration through
shell-common `motion.ts` (`motionMs`). At 0 the shells take the reduced-motion path (no view
transition, no Web Animations, no exit copies) and the CSS durations compute 0s. Non-motion timings
(hover and tooltip delays, long press, spring-loading, peek, toast lifetime) do not scale.

### 1.8 Iconography

- Library: **Lucide** (`lucide-react`).
- Stroke: 2 (Lucide default).
- Sizes: `12`, `14`, `16`, `18`, `20`, `24`. `IconButton` icon 16 (`xs`, `sm`) or 18 (`md`). Type icons in title bars, tile headers and icon boxes use `20`; crumb separators and the icon cell's Open use `12`.
- Color: always `currentColor`. Set color via `text-{token}` on parent.
- A card type may supply an inline SVG instead of a Lucide name ([02-card-types §2.1](spec/02-card-types.md) `IconRef`), sanitised by the shell.

### 1.9 Z-index Layers

| Layer           | Value | Use                                                                          |
| --------------- | ----- | ---------------------------------------------------------------------------- |
| `stage`         | 0     | Stage, tiles, top bar, docked panel, docked card beside the stage            |
| `tile-overlay`  | 10    | Trash drop tint over a tile (§3.11)                                          |
| `overlay-panel` | 40    | Navigation panel as an overlay or peek, its scrim; docked card as an overlay |
| `modal`         | top layer | Dialogs (native `<dialog>`, `showModal()`) + `::backdrop`, menus (manual popovers), decision 184 |
| `toast`         | 60    | Toast stack (§2.8); an open modal dialog (top layer) covers it               |

### 1.10 Title Bar Geometry

| Element               | Value                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| Stage title bar       | `py-3 px-4`, `gap-x-3 gap-y-2`, wraps (breadcrumb on its own row when narrow), `border-b border` |
| Docked card title bar | `py-3 px-3`, `gap-2`, one row, title truncates                                                   |
| Top bar (`classic`)   | 48px high, `px-3`, `gap-2`, `border-b border`                                                    |
| Thumbnail bar         | `py-2 px-3`, `gap-2`, `border-b border` @60%; the tile's one bar, no footer (decision 181)       |

---

## 2. Components

Each component below has: **anatomy**, **variants**, **states**, **tokens used**, and **a11y/behavior**.

### 2.1 IconButton

Single-icon control. Used in toolbars, title bars and the top bar.

**Variants**

| Property | Values                                          |
| -------- | ----------------------------------------------- |
| `size`   | `xs`, `sm` (default), `md`                      |
| `state`  | `default`, `hover`, `focus-visible`, `disabled` |

**Geometry**

| size | tap-target | padding | icon | Use                                                                 |
| ---- | ---------- | ------- | ---- | ------------------------------------------------------------------- |
| xs   | 24×24      | 4       | 16   | Thumbnail header toolbar only (288px tiles cannot fit 28px buttons) |
| sm   | 28×28      | 6       | 16   | Default                                                             |
| md   | 34×34      | 8       | 18   | Larger targets in bars                                              |

**Tokens**

| State         | Background  | Foreground              | Outline                         |
| ------------- | ----------- | ----------------------- | ------------------------------- |
| default       | transparent | `muted-foreground`      | —                               |
| hover         | `muted`     | `foreground`            | —                               |
| focus-visible | (inherits)  | (inherits)              | 2px ring `accent` (`ring-ring`) |
| disabled      | transparent | `muted-foreground` @50% | —                               |

Radius: `control`. Transition: `transition-fast`. Always provide `aria-label`. Disabled is
`aria-disabled`, not the native attribute: the button stays in the tab order and shows its
reason as tooltip and `aria-description` (plan decision 67).

---

### 2.2 EditableText

Click-to-edit text. Used for the Card name in the thumbnail bar and the stage / docked title.

| Property | Values                                  |
| -------- | --------------------------------------- |
| `state`  | `idle` (default), `editing`, `readonly` |

**Behavior** — click idle → editing (auto-focus, select all). `Enter` commits. `Escape` cancels. Blur commits. Whitespace-only rejected (revert). [05-shell §4.3](spec/05-shell.md).

| State    | Foreground   | Hover         |
| -------- | ------------ | ------------- |
| idle     | `foreground` | `accent`      |
| editing  | `foreground` | —             |
| readonly | `foreground` | —             |

Type: 14/20/400 (`text-sm`) in the thumbnail bar; Heading 1 / Heading 2 on the stage / docked card.

---

### 2.3 Stage card

The frame of the **full** size ([02-card-types §1 "Full"](spec/02-card-types.md)). One frame for every card at full size,
root included; the docked card ([05-shell §1.4](spec/05-shell.md)) uses the same frame beside the stage.

```text
┌─ stage card ──────────────────────────────────────────────────────────┐  bg: card, border: border, radius: card, shadow: card-resting
│  ┌─ title bar (§1.10) ───────────────────────────────────────────────┐ │  border-b: border
│  │ [≡] [breadcrumb]  [icon20] [NumberBadge] [H1 title]  [toolbar] [⋯] │ │
│  └───────────────────────────────────────────────────────────────────┘ │
│  ┌─ body ────────────────────────────────────────────────────────────┐ │  bg: desktop, p:6, overflow-auto, stable scrollbar gutter
│  │  ⟨the type's full view; a container shows the stage grid⟩         │ │
│  └───────────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

- `[≡]` panel toggle, breadcrumb and `[⋯]` workspace menu: layout `cards` only; in `classic` they
  sit in the top bar (§2.5).
- Stage grid: `auto-fill` tracks of `--chlorofil-tile-column` (288px), rows of
  `--chlorofil-tile-row` (148px), gap `--chlorofil-tile-gap` (24px); order = child order (with
  `packing: "dense"` gaps fill); each tile spans its resolved `cols` × `rows` (§2.4.2), with
  `fit: "row"` narrowed to its row band's free columns at the band's height.
- The UUID shows once, monospace Micro `muted-foreground`, truncated, with a copy button ([02-card-types §1](spec/02-card-types.md)).
- Docked card: side slot 360px wide at first, resizable from 280 to 640px (the device pref
  `ui.dockWidth`, [05-shell §1.4](spec/05-shell.md)); beside the stage at most half the row, as the overlay
  at layer `overlay-panel` with `shadow-lg` (viewport too narrow) at most the stage's width less
  1rem; title as Heading 2, Undock last in its one-row title bar; children as one column of
  thumbnails.
- Dock resize handle: on the dock's left edge, full height, 6px wide (12px on
  `(pointer: coarse)`), `cursor-col-resize`, transparent until hover (`primary` at 40%) or
  keyboard focus (`primary`); a vertical `separator` with the width as its value; ← / → 16px,
  Shift 64px, Home / End the limits, double click 360px. The navigation panel's handle is the
  same strip on the panel's right edge (→ widens), double click 288px; none on `(pointer:
  coarse)` or below `sm`.

---

### 2.4 Card *(the central primitive — three sizes)*

A Card has a stable identity (id, type, title, data). What changes between sizes is **how it
renders**, not what it is.

| Property        | Values                                                                                                                                                                                                   |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `size`          | `icon`, `thumbnail`, `full` — derived from depth relative to the focus (§0)                                                                                                                              |
| `tileSpan`      | `cols` × `rows` grid tracks, default 1×2 (288×320); the shorthand `thumbnailSize` `compact` 1×1, `regular` 1×2, `wide` 2×2 (per type, [02-card-types §2.1](spec/02-card-types.md), decision 213)                                                     |
| `capabilities`  | `{ canRename, canDelete, canResize, canMove, canDock, canMoveOut, canCopy, canAddChildren, canMoveChildren, canMoveChildrenOut }` — each defaults `true` ([01-model §1, §6](spec/01-model.md)); see §2.4.7 |
| `path`          | array of ancestor `{ id, title }` — drives the Breadcrumb on the stage                                                                                                                                   |
| `number`        | dot-path string `"1.2.3"` — drives the NumberBadge                                                                                                                                                       |

#### 2.4.1 Size: `icon`

A cell in a thumbnail's body: two rows of 3 columns (≤ 6 cells), or of 6 in a tile at least 36rem
wide (a `wide` tile, ≤ 12 cells), by a container query on the tile ([05-shell §10](spec/05-shell.md)).

```text
┌───── 80 wide ──────┐   cell: p-1, gap 1.5, radius card, hover bg muted @60%; three fill a 288px tile's body
│      ┌──────┐    ⤢ │   ← box 40×40, radius icon, no border or shadow, bg muted @70% → muted (accent) on hover;
│      │ ⟨20⟩ │      │     type icon 20, muted-foreground (accent on hover); ⤢ = Open (`Maximize2` 12), decorative,
│      │      │      │     only with `chrome.openGlyph` (default off, decision 208)
│      └──────┘      │
│   ⟨name, wrapped   │   ← 12/15 medium, centred, balanced; breaks only between words (never
│    on words…⟩      │     hyphenated), two lines, then an ellipsis
└────────────────────┘
```

- The whole cell is the Open button target ("Open `<number>` `<title>`"); activating it focuses that
  card ([02-card-types §1](spec/02-card-types.md)).
- The caption is the name only (decision 181): the number is not drawn at icon size; it stays in the
  accessible name and the caption's tooltip (`<number> <name>`).
- Name lines: 2 in either row; no hyphen ever stands before the ellipsis. "+N more" in the last cell
  when the children do not fit.
- Keyboard focus: the Open button's ring 2px outside it (§1.6).

#### 2.4.2 Size: `thumbnail`

Preview tile in the stage grid. Fixed size per span (decisions 211–213; default 1×2 = 288×320);
never grows with content.

- Grid (decisions 212, 218): `grid-template-columns: repeat(auto-fill,
  minmax(var(--chlorofil-tile-column, 288px), 1fr))`, `grid-auto-rows: var(--chlorofil-tile-row, 148px)`, `gap: var(--chlorofil-tile-gap,
  24px)`, `grid-auto-flow: row` (`row dense` with `packing: "dense"`; with `fit: "row"` each
  tile's `--chlorofil-tile-cols` / `-rows` is its row band's fitted span, decision 217); the three properties come
  from page CSS, the mount option `tiles` (on the mount) or the container's grid options (on its
  grid). Every tile grid (stage, bin, dock) stretches its tracks to the full width
  (`minmax(column, 1fr)`, tiles fill their area), so no leftover strip opens at any width;
  the stage and dock bodies reserve the scrollbar on both edges (`scrollbar-gutter: stable
  both-edges`): no shift when it appears, equal space left and right (decision 218).
- A tile of `c` × `r` carries `--chlorofil-tile-cols: c` and `--chlorofil-tile-rows: r`
  (`tileFrame`, `tileGridItem`): `grid-column: span c`, `grid-row: span r`, width
  `c·column + (c−1)·gap`, height `r·row + (r−1)·gap`, `contain-intrinsic-size` the same. 1×1 =
  288×148, 1×2 = 288×320, 2×2 = 600×320, 3×1 = 912×148 at the defaults; in a tile grid the
  width is the stretched area instead (`--chlorofil-tile-width: 100%`, decision 218), at least
  that.
- The body's size class: a one-row tile is `compact`, two columns or more `wide`, else `regular`
  (`data-tile-size`; `data-tile-span` "2x3").
- Shapes (decisions 257–258, 05-shell §1.6.1; `data-tile-shape`): `rect` is the tile below;
  `circle`, `pill` and `hexagon` keep the grid box and draw the surface inside it (3px in, so the
  shaped focus ring has room): `circle` an ellipse of the box and `pill` round ends on the short
  side, both `bg-card` with the `border`; `hexagon` flat top and bottom, points left and right,
  `bg-card` with a soft drop shadow. The bar and body sit in the shape's safe box (frame
  padding: circle 14.65% per axis, pill 14.65% of the short side, hexagon 25% of the width at
  each side). Selection ring and drag visuals stay rectangular.
- Breakpoints (decisions 259–260, 05-shell §1.6.2): a grid carries `data-tile-breakpoint`; its
  tiles take the spans set for it.

```text
┌─ tile (288 × 320) ───────────────────────────┐  bg: card, border: border, radius: card, shadow: card-resting → card-hover on hover
│  ┌─ bar (§1.10), rule border @60% ─────────┐ │
│  │ [icon20] 1.2 [name…………………………]       3 │ │  number subtle, tabular; name EditableText (flex-1, truncates);
│  └─────────────────────────────────────────┘ │  rollup count subtle at the right end; toolbar over it on demand
│  ┌─ body ──────────────────────────────────┐ │  p:4 (compact: px-4 py-1.5), text-sm, overflow hidden
│  │  ⟨the type's thumbnail view⟩            │ │
│  └─────────────────────────────────────────┘ │
└──────────────────────────────────────────────┘
```

- One bar (decision 181): type icon, the subtle `NumberBadge` (`tabular-nums`, the UUID its
  tooltip), the summary badge, the editable name, the rollup count (the card's live children, "3"
  with "3 cards" as tooltip and accessible text; none without children) and the toolbar. No
  footer; the body has the rest of the tile.
- Child icons in the body (§2.4.1). Body content never scrolls; what does not fit is clipped with a
  "+N more" line.
- Tile preview (decision 189): instead of icons, `list` rows (28px, 2px apart, radius md, hover
  `accent`; type icon 16 `muted-foreground` → `primary` on hover, title 12 medium truncated, summary
  badge, `Maximize2` 12 only with `chrome.openGlyph`, decision 208) up to 7, or a `table` (header 11 medium `muted-foreground`, 24px; columns
  Title, Type 80px, Changed 72px; rows 28px, 2px apart, hover `accent` with rounded ends, the
  title cell's Open button covering the row with its focus ring inset) up to 6; the last slot
  "+N more" (`cardPreview*` in shell-common/classes.ts).
- `compact` (one row): the bar and one summary line; no child icons. `wide` (≥ 2 columns): the
  wide icon grid (12 cells). With `clamp: "shrink"` a span wider than the grid's columns takes the
  columns that fit; with `keep` the grid scrolls.
- The docked card's placeholder tile keeps the bar (number and name, not editable) over its
  "Docked" body.
- The toolbar shows on demand (decision 181): opacity 0 at rest, 1 while the tile is hovered,
  holds keyboard focus or has a menu open (`aria-expanded`), and always on devices without hover
  (`(hover: none)`). Opacity only: its buttons stay in the tab order and the accessibility tree.
- The rollup count sits at the bar's right end, under the toolbar's room: at rest it shows at the
  right edge, the shown toolbar (on the bar's surface) covers it. Without hover it is in the bar's
  flow before the toolbar.
- Keyboard focus on the tile: the ring 2px outside its border (§1.6).
- Number badges drop for `display.number: false` / `chrome.numbers: false` ([05-shell §4.1](spec/05-shell.md)).
- Off-screen tiles skip rendering (`content-visibility: auto` with the tile's intrinsic size).
- Resize handle ([05-shell §1.6](spec/05-shell.md), `tileResizeHandle`): a 20px box in the
  bottom-right corner, `cursor-nwse-resize`, six 3px dots 5px apart in a corner triangle (the
  resize grip's dots), `muted-foreground` and `primary` on hover; opacity 0 at rest, 1 while the
  tile is hovered, holds focus or a resize runs; focused it fills `primary` with
  `primary-foreground` dots; none on `(pointer: coarse)`. While dragging, the snapped span's
  outline (`tileResizeOutline`): 2px dashed `primary` on a `primary` 5% fill, radius `lg`, in the
  top layer over the tile's origin, its size following the span over `transition-enter`
  (motion-scaled); the label (`tileResizeLabel`) "2×1" in Micro `primary-foreground` on `primary`,
  bottom right.
#### 2.4.3 Size: `full`

The stage card (§2.3). The shell owns the title bar; the type's `full` view is mounted into the
body.

#### 2.4.4 Toolbar contents per size

[05-shell §4.1](spec/05-shell.md): the toolbar shows the most-used verbs; everything else is in the card menu
(§2.4.5). Groups are separated by 1px vertical dividers.

| Size        | Toolbar (groups)                                    |
| ----------- | --------------------------------------------------- |
| `icon`      | Open (the whole tile)                               |
| `thumbnail` | `[Add] \| [⋮ Card actions] \| [Open]`               |
| `full`      | `[Add] \| [Share, ⋮ Card actions] \| [Zoom out]`    |

The `Plus` (Add) action is the **canonical creation surface** — there is no global "new card"
button (§3.8). Rename: click the title. Move: drag the tile, or the card menu's Move to….
Labels (`aria-label` and the tooltip) come from the shell's `strings` ([05-shell §1.2](spec/05-shell.md)).

#### 2.4.5 Card menu

[05-shell §3](spec/05-shell.md): `⋮` on thumbnails and the stage, right-click, Shift+F10 / ContextMenu key,
long-press. `Menu` component: `card` surface (`--popover`), `border`, radius `control`, shadow
`modal`, layer `modal`; items 14/20 with a 16 icon; disabled items `muted-foreground` @50% with
the reason as tooltip. A submenu item (Size, `Scaling` icon) ends in a 14 `ChevronRight`
(`muted-foreground`); its submenu opens 4px to the item's end, its first item level with it,
flipped to the other side near the viewport's edge; the Size presets have no icon and their span
("2×3") as the second line, the check (`primary`) on the current one.

#### 2.4.6 Slots

- `icon` — `IconRef`: a Lucide name or a sanitised inline SVG ([02-card-types §2.1](spec/02-card-types.md)).
- `body` — the type's view for that size (`CardView`, framework-agnostic, [03-views §1](spec/03-views.md)); a container's
  full view is the stage grid of its children.
- `emptyState` — content rendered when the Card is a container and has no children. See §3.8.
- `recommendedActions` — primary suggested actions. See §3.9.

#### 2.4.7 Toolbar adapts to capabilities

[05-shell §4.1](spec/05-shell.md), plan decision 67: a control unavailable now is **disabled**, with the
`canCall` reason as its tooltip and `aria-description`. A control the card's type can never use
is **hidden**, because a permanently greyed control reads as broken: Add (`Plus`) on a type with
`acceptsChildren: false`. Controls refused with a permanent placement code (`notMovable`,
`cannotLeave`, `childrenLocked`, `childrenKept`, `notCopyable`, `childrenClosed`, `acceptsNone`)
are left out (decision 95). An Unknown-type card keeps Add disabled with a reason. A type may
override hide / disable per action with `controls` ([02-card-types §2.1](spec/02-card-types.md)). In Add, a type refused by
`maxPerParent` or `singleton` drops out of the list and a full `maxChildren` disables Add with
the `parentFull` reason; Duplicate, Restore and Move picker rows refused with `parentFull` or
`singletonExists` are disabled with the reason ([01-model §6](spec/01-model.md)).

| capability | effect |
| ----------- | --------------------------------------- |
| `canRename` | Rename disabled; EditableText is readonly |
| `canDelete` | Delete disabled |
| `canResize` | Open / Zoom out disabled |
| `canMove` | Move to… disabled; drag handle inert |
| `canDock` | Dock to side (`PanelRight`, card menu) left out; turning it off undocks the card ([05-shell §1.4](spec/05-shell.md), decision 93) |
| `canMoveOut` | Move to… left out (`cannotLeave`); drag only reorders among siblings; drop on the trash still works |
| `canCopy` | Duplicate left out (`notCopyable`); Ctrl/Cmd+D consumed with no copy; Alt-drop no-drop; also when a descendant has it false |
| `canAddChildren` | Add (`Plus`) and recommended actions left out (`childrenClosed`); drops on its centre or crumb are no-drop; its Move picker row is disabled with the reason |
| `canMoveChildren` | on the parent: its children's Move to… left out and drag / Alt+Shift reorder refused (`childrenLocked`) |
| `canMoveChildrenOut` | on the parent: its children reorder; Move to… left out (`childrenKept`) |

#### 2.4.8 a11y

[05-shell §6.1](spec/05-shell.md): icon = `<button>`, thumbnail = `<article>`, stage = `<main>` (not a dialog).
Toolbar buttons have `aria-label`s. Tab order: bar (name, then toolbar L→R) → body.

---

### 2.5 Shell bars and panel

- **Top bar** (layout `classic` only, §1.10): panel toggle, breadcrumb, sync indicator, theme
  toggle, workspace menu; `card` surface.
- **Navigation panel** ([05-shell §2.3](spec/05-shell.md)): 288px wide at first, resizable from 240 to 480px
  (the device pref `ui.panelWidth`, decision 206; at most the viewport less 48px), below `sm` 320px
  (at most the viewport less 48px); docked at ≥ 1024px, otherwise an overlay at layer
  `overlay-panel` with the `overlay` scrim below `sm`; hover peek as
  a floating card (`popover`, `shadow-md`, radius `card`). Docked in `classic`, it recedes: `muted`
  at 40%, no shadow (§1.6); docked in `cards`, a card left of the stage card (`card`, radius
  `card`, `shadow-sm`, 8px gap, decision 223); section headings (Pinned, Recent, Cards) `foreground` at 65%. Tree rows 32px
  (44px on `(pointer: coarse)`), radius `control`; at rest dimmed text (`foreground` at 65%:
  `muted-foreground` on the panel's tint is under 4.5:1 in light),
  `accent` on hover, the focused card's row the selected tint with `primary` text, deeper
  (`primary` at 15%) on hover; rows 2px apart. A row's expand chevron and its hover `⋮` are one
  24px square control each with a 14px icon (`treeChevron`, `treeRowMenu`); the `⋮` is hidden
  under `(hover: none)`, where the long press opens the menu.

---

### 2.6 Breadcrumb

Path navigation in the stage title bar (layout `cards`) or the top bar (`classic`). [05-shell §2.2](spec/05-shell.md): ancestors plus the current card; `…` folds hidden ancestors into a menu; every separator is
a menu of the preceding crumb's children; no trailing separator.

```text
[ Workspace › Project › … › Notes ]
```

**Tokens**

| Element       | Tokens                                                      |
| ------------- | ----------------------------------------------------------- |
| crumb (idle)  | `muted-foreground`, Micro (11/14/500), max 160px, truncates |
| crumb (hover) | `foreground`, underline                                     |
| current       | `accent`, max 320px, truncates                              |
| separator     | `ChevronRight` 12 on a 28×28 target, `muted-foreground`     |

**Behavior** — click a crumb → that card becomes the focus. Full label in the `title` tooltip.

**a11y** — `<nav>` with the shell's breadcrumb label; each crumb a real `<button>`; the current
card `aria-current="page"`.

---

### 2.7 NumberBadge

Compact chip showing a Card's dot-path within the tree (`1`, `1.2`, `1.2.3`), in the UI sans with
tabular figures, before the title. Never shrinks.

| Property | Values                                                         |
| -------- | -------------------------------------------------------------- |
| `value`  | string — dot-path (e.g. `"1.2.3"`)                             |
| `tone`   | `default` (full title bar), `subtle` (thumbnail bar)           |

**Geometry**

| Element        | Value                                                |
| -------------- | ---------------------------------------------------- |
| padding        | 6px / 4px (`default`); none (`subtle`)               |
| radius         | `icon` (`rounded-md`)                                |
| font           | `font-sans tabular-nums`, 11px, line-height 1, 500   |

**Tokens**

| Tone      | Background       | Foreground          | Border          |
| --------- | ---------------- | ------------------- | --------------- |
| default   | `muted`          | `foreground`        | none            |
| subtle    | transparent      | `muted-foreground`  | none            |

Not rendered for a type with `display.number: false` or under shell option
`chrome.numbers: false` ([05-shell §4.1](spec/05-shell.md)). The card's UUID is its `title` tooltip.

---

### 2.8 Toast

[05-shell §5](spec/05-shell.md). Stack fixed bottom-right (`bottom-4 right-4`), width `min(24rem, 100vw −
2rem)`, gap 2, layer `toast`, newest at the bottom.

| Element | Tokens |
| ------- | ------ |
| toast | `card` surface (`--popover`), `border`, 4px left edge in the level's tone (`info` / `success` / `warning` / `danger`), radius `icon`, `shadow-lg`, text 14/20 |
| action | text button, `accent`, radius `control`; disabled `muted-foreground` @50% |
| dismiss | IconButton `X` |

---

### 2.9 Dialog and Button

`Modal` / `ConfirmDialog`: a native `<dialog>` opened with `showModal()` in all shells (decision
184), its `::backdrop` `overlay` (`dialogBackdrop`); panel `card` surface, radius `modal`, shadow
`modal` (`dialogPanel`, placed by `dialogPlacement`). Sheets (shortcuts, activity): `p-6`, max 80vh, scrolling. Destructive
confirms default to Cancel.

`Button` variants: `primary` (`accent` fill, `accent-foreground` text, hover fill @90%),
`secondary` (default; `border`, transparent, `foreground` text, hover `muted`), `destructive`
(`danger` fill, its foreground text, hover fill @90%), `ghost` (transparent, hover `muted`);
padding 8px / 14px, radius `control`, 14/20/500, focus ring (§2.1), disabled @50%. One size; the
Manage workspaces row overrides it: Rename `ghost` 32px high, horizontal padding 8px, 12px text;
Delete `ghost` 32px square icon button. Every shell draws it from `buttonBase` and
`buttonVariant` (`shell-common/classes.ts`).

### 2.10 Form controls

Native controls (`input`, `select`, `textarea`, checkbox, radio) in all shells and the built-in
card views take one shared class each (`shell-common/classes.ts`, plan decision 113):

| Class | Controls | Style |
| --- | --- | --- |
| `fieldInput` | text, email, URL, password, number, date, time | `background` fill, 1px `border-strong`, radius `control`, padding 6px / 8px, 14px text, `muted-foreground` placeholder |
| `fieldSelect` | single-choice `select` | `fieldInput`'s box, native arrow removed, a `muted-foreground` caret 8px from the right edge |
| `fieldTextarea` | `textarea` | `fieldInput`'s box; height and resize set by the view |
| `fieldCheckbox` / `fieldRadio` | checkbox / radio | the browser's own control at 16px, tinted by `accent-color` (`accent`); the browser picks a contrasting mark for any theme |

States: focus = the 2px `accent` focus ring (§2.1; text fields also take an `accent` border,
checkbox and radio an outline 2px off the box); `aria-invalid` = `danger` border; disabled @50%
with a not-allowed cursor. Each class is complete on its own; when the preset loads
`@tailwindcss/forms` (optional, class strategy) its `form-input` / `form-select` /
`form-textarea` class refines the box underneath. Checkbox and radio stay native: a drawn mark
would bake one colour that a theme swap cannot change.

`controlScheme` sits on `<html>` and on each Web Components shell frame: `color-scheme` follows
the `dark` class (native popups, date and time pickers, number spinners and scrollbars draw in the
theme) and `accent-color` is `accent`. Inline editors (title, quick-switcher search) and the note
editor keep their own borderless or card-surface look and inherit the scheme.

### 2.11 Shell parts

Parts all shells draw from `shell-common/classes.ts`:

| Part | Class | Style |
| --- | --- | --- |
| Quick switcher ([05-shell §2.7](spec/05-shell.md)) | `switcherPanel` | `card` surface (`--popover`), `border`, radius `modal`, `shadow-2xl`; 560px wide, top at 12vh, max height 76vh; below `sm` full screen, no radius |
| Workspace menu ([05-shell §1.2](spec/05-shell.md)) | `workspaceMenuWidth`, `workspaceMenuGrid`, `workspaceMenuNextColumn` | `Menu` popup; one column below `sm`, two from it (max `min(36rem, 100vw − 16px)`), a `border` rule between columns |
| Save status ([06-persistence-sync §1.1](spec/06-persistence-sync.md)) | `syncStatusLine`, `menuSyncStatus` | 12px `muted-foreground` text with a 14px icon (`accent` on a problem); gap 8px under the workspace menu's columns |
| Save-failure banner ([06-persistence-sync §1.1](spec/06-persistence-sync.md)) | `saveFailureBanner` | full width, `accent` fill, `accent-foreground` 14/20/500 text, centred, one truncated line |
| Size warning banner ([05-shell §10](spec/05-shell.md)) | `sizeWarningBanner` | full width, `warning` @10% fill, `warning` bottom border, `foreground` 14/20/500 text, centred, one truncated line |
| Shortcut key cap ([05-shell §5.4](spec/05-shell.md)) | `keyCap` | `muted` fill, `border`, radius 4px (`rounded`), sans 12px / 500 tabular `foreground`, one line (the monospace stack lacks the arrow glyphs) |
| Notification bell count | `bellCount` | pill over the icon's top right corner, min 16px wide, `accent` fill, `accent-foreground` Count text (§1.3) |
| Inbox item | `inboxItem`, `unreadMark`, `readMark` | row with `border`, radius `icon`, padding 8px / 12px, 14px text; an 8px `accent` dot marks unread, an empty 8px slot read |
| Manage workspaces row | `workspaceRow`, `workspaceRowName`, `workspaceActiveBadge` | `border`, radius `card`, padding 12px; name 500 `foreground`, underlined on hover; Active marker `accent` @10% fill, `accent` 12px/500 text, radius 4px; Rename and Delete as in §2.9 |

---

## 3. Patterns

### 3.1 Navigation is explicit

Size changes come from Open, Zoom out, Escape, the breadcrumb, the panel, the quick switcher and
the navigation keys ([05-shell §2.1–§2.6](spec/05-shell.md)). Every one also has a visible, labelled control.

### 3.2 Selection

Click / Enter on an icon or thumbnail opens it ([02-card-types §1](spec/02-card-types.md)). Selection is
separate from keyboard focus and opt-in (decision 157;
[03-views §3.3](spec/03-views.md), [05-shell §4.10](spec/05-shell.md)): Ctrl/Cmd-click or Space toggles,
Shift-click or Shift+Arrow extends, long-press starts selection mode on touch; in every layout
(rows, grid and board tiles, `icons` cells, calendar items, timeline bars; decisions 201, 209). A
selected tile, icon cell or row takes the selected tint (`primary` at 10%, §1.2 "States") plus the 2px `accent` ring of §2.1; a check glyph (`Check`, 16px)
sits where the row's icon is. A selected calendar item takes the tint and a `ring`-coloured
border; a selected timeline bar keeps its `primary` fill and takes the 2px ring, offset 1px. With one or more selected, a bulk bar replaces the layout's header
row: count ("N selected", `selectedCount`), Move to…, Duplicate, Archive (under an archive
owner), Delete, the shared `batch` actions, Clear; same IconButton / Button sizes as the toolbar.

### 3.3 Drag styling

[03-views §4](spec/03-views.md). While dragging: the dragged card uses `shadow/drag-preview`, opacity 70%
(`chrome.dragOpacity`, `--chlorofil-drag-opacity`); the source tile stays at 30% opacity
(`chrome.dragSourceOpacity`, `--chlorofil-drag-source-opacity`; decision 191). Drop on a card's centre 50% nests (2px `accent` ring), its edges
reorder; drop on the trash: §3.11.

**Reorder line** (decision 210). While a valid drop is over a tile's, icon cell's or preview row's
edge zone: a 2px `primary` bar (`bg-primary`, `rounded-full` caps) centred in the gap between the two
items the card lands between, as long as the item across (vertical between items in a row,
horizontal between stacked rows); `gap/2` outside the item when it has no neighbour on that side.
An overlay at the top layer (`pointer-events-none`), never shifting layout; one at a time; none for
invalid drops, the centre, the trash, Alt-copy shows the same line. Shell-common
`reorderLineClass`.

### 3.6 Empty root

An empty root shows the root's empty state (§3.8) with its recommended actions ([02-card-types §1](spec/02-card-types.md)).

### 3.8 Empty-state copy convention

Every container Card defines its own empty-state when it has no children. There is **no global "create card" surface** — creation always happens inside a Card.

**Anatomy**

```text
┌─ card-body (centered) ────────────────────────┐
│        ┌──────────┐                           │
│        │  ⟨icon⟩  │   ← 48×48 circle, bg: muted, color: muted-foreground
│        └──────────┘                           │
│                                               │
│   ⟨copy⟩  max ~60 chars/line                  │   ← muted-foreground, text-sm
│                                               │
│   [ recommended actions ]                     │   ← see §3.9
└───────────────────────────────────────────────┘
```

**Copy rules**

- First line: what this Card is for ("This nested card is empty.")
- Second line, when there are no recommended actions: how to populate it, **referencing the toolbar action explicitly** ("Click the **+** icon in the toolbar above to add cards.")
- Use `<strong>` to bold the icon name. Don't use it for emphasis elsewhere.
- Maximum two sentences.

**Variants by Card role**

The consumer of `Card` provides the copy; the design system enforces the structure (icon + copy +
recommended actions), not the words. The built-in `container` uses one line, since its
recommended actions sit right below ([02-card-types §1](spec/02-card-types.md)):

| Card role         | Icon         | Copy                                                                                   |
| ----------------- | ------------ | -------------------------------------------------------------------------------------- |
| Workspace root    | `LayoutGrid` | "Welcome to ChloroFilOS. This workspace is empty."                                     |
| Generic container | `Folder`     | "This nested card is empty."                                                           |
| Custom (typed)    | varies       | Domain-specific; ends with a toolbar-icon reference when it has no recommended actions |

### 3.9 Recommended actions

A Card may declare `recommendedActions` — primary suggested next steps, distinct from the toolbar. Toolbar = always-available verbs; recommended actions = contextual suggestions.

```ts
type Action = {          // [02-card-types §2.1](spec/02-card-types.md) RecommendedAction
  label: string;          // visible button text
  icon: IconRef;          // leading icon, size 16
  onClick(ctx: FullContext): void;  // or, instead: tool: { name, args }, a registry call
  intent?: 'primary' | 'secondary'; // default: 'primary' for the first, 'secondary' for the rest
};
```

**Rendering** (full view only, at most 3; the shell renders them for every type, [02-card-types §2.1](spec/02-card-types.md))

| Card                                  | Where                                                                                                                                                                 |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Empty (no children, accepts children) | Centered below the empty-state copy, wrapping.                                                                                                                        |
| Populated                             | Strip at the top of the body with a dismiss button (`X`, "Dismiss suggestions"); dismissal per card and persisted (`ui.dismissedActions`, tool `ui.actions.dismiss`). |

A type opts out with `display.recommendedActions: false` when its view renders its own. The
built-in container returns its actions only while empty, so it shows no strip.

**Visual** — `Button` (§2.9): `primary` intent = `primary` variant, `secondary` intent =
`secondary` variant. Gap between buttons: `2` (8px).

**Rule of thumb**

- 0 actions: read-only cards.
- 1 primary action: most common (e.g. "Add card").
- 2–3 actions: when there's a meaningful alternative ("Add card" / "Add note" / "Import workspace…").

### 3.10 System-root cards

The workspace root declares reduced `capabilities` ([01-model §1](spec/01-model.md)):

| Card           | canRename | canDelete | canResize | canMove | canDock               |
| -------------- | --------- | --------- | --------- | ------- | --------------------- |
| Workspace root | yes       | **no**    | **no**    | **no**  | refused `notDockable` |

It sets none of the placement flags. Its disabled controls stay visible with the reason as
tooltip (§2.4.7). The built-in `trash` and `templates` are ordinary cards the user places ([02-card-types §4](spec/02-card-types.md)); the trash: §3.11.

### 3.11 Trash

[02-card-types §4](spec/02-card-types.md) `trash`, [05-shell §4.6](spec/05-shell.md), [03-views §4](spec/03-views.md). Icon `Trash2` (the type icon; Delete keeps `Trash2` too).

**Tile.** Standard thumbnail / icon (§2.4): "N items" and "Next removal `<date>`" (the oldest
purge date), both from `ctx.bin.items`; no child-icon grid (items are not tiles). Empty: "The
trash is empty."

**Drop target.** While a draggable card that the trash accepts is over the tile (or the trash's
full-view body when it is the stage): 2px ring `danger` (`ring-destructive`) and a `danger` @10%
tint (`bg-destructive/10`) over the tile at layer `tile-overlay`, the tile's icon in `danger`;
`aria-label` of the highlight = `dropToTrash`. Replaces the `accent` nest ring ([03-views §4](spec/03-views.md)); no edge
zones. Not shown for Alt (copy) drags or refused sources.

**Full view.** Body, top to bottom:

```text
┌─ Trash ────────────────────────────────────────────────────┐
│ Keep deleted cards for [ 30 ] days          [ Empty trash ] │  ← header row
├────────────────────────────────────────────────────────────┤
│ ⟨type icon⟩ Title                     [ Restore ] [ Delete permanently ] │
│             From Root › Clients · Deleted 3 days ago · Removed for good on 7 Nov 2026 │
│ …                                                          │
└────────────────────────────────────────────────────────────┘
```

- Header: retention as a number input (1–365; commits on blur / Enter via
  `card.trash.setRetention`; out of range shows the field error `retentionRange`) with
  `retentionLabel` / `retentionUnit`; Empty trash = `destructive` button, right-aligned, disabled
  while empty.
- List: `role="list"`, newest `binned.at` first, windowed (only rows near the viewport render).
  Row: type icon (16), title (14/20/500, truncated), second line `muted-foreground` 12/16:
  `trashedFrom` (names the root when `binned.from` no longer accepts the card, [05-shell §4.6](spec/05-shell.md)) ·
  `trashedAgo` / `trashedAgoOne` / `trashedToday` · `purgeIn`. Actions right: Restore
  `secondary`, Delete permanently `ghost` with `danger` text. Row height 56 (64 on
  `(pointer: coarse)`); divider `border`. Rows wrap their actions below the text under 480px. A
  highlighted item (focus redirected from a link, pin or deep link) gets the `muted` background
  and keyboard focus once.
- Keyboard: Tab reaches each row's buttons; Delete on a focused row = Delete permanently (its
  dialog); no other keys.
- Dialogs: `ConfirmDialog` with `destructive` confirm ([05-shell §1.2](spec/05-shell.md) `deletePermanently*`,
  `emptyTrash*`); default button Cancel.
- Empty state (§3.8): icon `Trash2`, copy `trashEmpty` + `trashEmptyBody` ("Deleted cards stay
  here for 30 days."; `trashEmptyBodyOne` at 1 day). No recommended actions; the second line names
  no toolbar icon (exception to §3.8's rule: nothing to add here).

**Link to a card in trash.** Status pill "In trash", `warning` tone; body `inTrashBody`; Open
goes to the trash ([04-facts-query §6](spec/04-facts-query.md)).

**Pinned row of a card in trash.** Title `muted-foreground`, suffix "In trash" 12/16 ([05-shell §2.3](spec/05-shell.md)).

### 3.12 Layouts

Decision 154 ([03-views §3](spec/03-views.md)). A full view renders a set of cards in one
of eight layouts; all use the existing card sizes and tokens:

| Layout | Item | Visual |
| --- | --- | --- |
| `grid` | thumbnail tile | the child grid; `wide` tiles span two columns |
| `icons` | icon cell | the 80px child icon cell of §2.4.1 (icon box, 2-line clamped title, badge) in `repeat(auto-fill, minmax(5.5rem, 1fr))` columns, 8px column and 16px row gaps, cells centred; every item, no "+N more"; selected: the tint and 2px `ring` (decision 209) |
| `list` | row: 16px type icon, title, summary line | rows 40px, divider `border`, `NumberBadge` before the title |
| `table` | row of cells | sticky header 12/16 `muted-foreground`, header click sorts (chevron glyph); an editable cell shows the `control` focus ring when editing |
| `board` | thumbnail tile in a lane | lanes 314px (a 288px tile, 12px padding, 1px border), `card` background, header with lane value and count; trailing "None" lane; drop target lane takes the `accent` ring |
| `calendar` | icon tile on a day | month grid under a row of weekday column headers (locale short names, Monday first, 11/16 uppercase `muted-foreground` on `muted`); today's date a filled `accent` (`primary`) circle; a day shows 3 items then "+N more"; an item takes the `accent` hover |
| `timeline` | bar from start to end | bars `primary` at 80% opacity on `muted` rows, 1-day minimum width; `primary` at 90% on hover |
| `tabs` | tab tile in a strip | strip `border-b border`, `gap-1`, `px-2`, no scroll (overflow → "+N" `IconButton` `xs`); tab tile 32px high, max 14rem: 16px type icon, `NumberBadge`, 1-line truncated title, badges, the thumbnail's tile code (§2.4.2), close `IconButton` `xs` on hover / focus / active; radius `card` top corners; active: `card` background joined to the panel (no accent bar), text `foreground`; inactive: `muted-foreground`, hover `muted` @60%; focus ring per §1.6; the panel below is the child's full view on `card` |

Group headers (`grid`, `icons`, `list`, `table`) are 12/16 uppercase `muted-foreground` with a count.
Empty sources show the parent type's empty state (§3.8). `readOnly` hides edit affordances.

### 3.13 Leaf cards

Decision 156 ([02-card-types §2.4](spec/02-card-types.md), [05-shell §2.10](spec/05-shell.md)).
Leaf cards (comments, entries, line items, `file`) render as rows inside their parent's full view
or layout, never as tiles or panel-tree rows. A row is the leaf's thumbnail view in a row frame
with the `⋮` card menu at its end (visible on hover and focus, always on touch). Reaching a leaf
(switcher, pin, link) focuses the parent and scrolls the row into view with the highlight of
§3.11 (`muted` background, keyboard focus once).

### 3.14 Archive

Decision 159 ([01-model §4](spec/01-model.md), [05-shell §4.7](spec/05-shell.md)). An archive
owner's full view lists its archive as a collapsible section after its children: title
"Archive" with a count, rows as the trash's (§3.11) without the purge date. Icon `Archive`.
Archived items show nowhere else (search, queries, rollups). A reference to an archived card shows
the status pill "Archived", `warning` tone (`strings.inArchive`).

### 3.15 Badges

Decision 161 ([02-card-types §2.7](spec/02-card-types.md), [05-shell §4.11](spec/05-shell.md)). A
summary `badge` renders as a pill 16px high, 11/16 500, radius full, after the `NumberBadge`
(§2.7) on the icon tile's corner, in the thumbnail header and at the end of the panel-tree row;
tone colours as the status pill tones; values above 99 show "99+". A saved view's badge is its
live match count.

---

### 3.16 Assistant composer

Place removable card and file chips above the growing Markdown textarea. Keep Send or Stop
beside it. Give each removal button an accessible name including the chip label. Use a scoped
combobox for mentions and Add context. Show context size and included cards in a disclosure.

## 4. Theming

Dark is the default and light is the second mode; the user may also pick System, which follows the
device's `prefers-color-scheme` ([05-shell §6.3](spec/05-shell.md)). In code the dark set is selected by the `dark` class on `<html>` (shadcn/ui convention).

Themes are shadcn/ui themes ([05-shell §8–§9](spec/05-shell.md)): any published shadcn theme's variables replace the default values.
