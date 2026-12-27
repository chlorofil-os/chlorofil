# User guide

How to use a ChloroFilOS workspace, in the default shell with the built-in card types. An
application adds its own card types and may change wording and chrome. The normative text is
[05-shell](../specs/spec/05-shell.md).

## Cards

Everything in a workspace is a card, and cards nest to any depth. One card, the root, holds all
the others.

A card shows at one of three sizes:

- **Icon:** its icon and title, in the navigation panel and the breadcrumb menus.
- **Tile:** a thumbnail inside its parent, with its number, title, a summary and its actions.
- **Full:** the card opened on the stage. Exactly one card is open at a time.

Tiles and titles carry a dotted number such as `1.3.2`, the card's place in the tree. Numbers
change when cards move; links do not, because each card also has a permanent id.

## Getting around

- **Open a card:** Open on its tile, a row in the navigation panel, an item in a breadcrumb menu,
  or a quick-switcher result.
- **Zoom out:** the Zoom out button, `Escape`, `Alt+↑`, or a crumb in the breadcrumb.
- **Siblings:** `Alt+,` and `Alt+.` open the previous and next sibling.
- **Back and forward:** the browser's buttons, or `Ctrl/Cmd+[` and `Ctrl/Cmd+]`. Every card has
  its own URL (`#/w/<workspace>/c/<id>`), so links and bookmarks work; the shorter `#/c/<id>` opens
  the card in the last active workspace.

### Breadcrumb

The breadcrumb shows the path from the root to the open card. A crumb opens that ancestor; the
chevron after a crumb lists that card's children. After zooming out, the cards you came from stay
as dimmed crumbs so you can go back down.

### Navigation panel

`Ctrl/Cmd+\` or the panel button shows and hides it. It has three sections: Pinned, Recent (the
last five cards) and Cards (the tree). Right-click a row, or use its `⋮`, for the card menu. The
panel's right edge drags to resize it.

### Quick switcher and command palette

`Ctrl/Cmd+K` opens one box that does three things:

- **Jump:** type part of a title. Empty, it lists recent and pinned cards.
- **Search content:** matches inside cards appear under "In content" with a snippet.
- **Run a command:** command names match too ("Rename", "Theme: Dark", "Empty trash"); start with
  `>` to list commands only. Commands act on the open card.

## Working with cards

### Add

The Add button (`+`) on the open card or on a tile adds a child and puts its title in edit mode.
When the parent accepts several types, Add opens a menu of them; "New from template" lists the
cards kept in the Templates card.

### The card menu

The same menu opens from a tile's `⋮`, the open card's toolbar, a right-click, `Shift+F10`, or a
long press on touch screens.

| Item | What it does |
| --- | --- |
| Open | opens the card on the stage |
| Rename (`F2` on a tile) | edits the title in place; `Enter` commits, `Escape` cancels |
| Pin / Unpin | keeps the card in the panel's Pinned section |
| Dock to side / Undock | shows the card beside the stage while you work on another |
| Size | sets how many columns and rows the tile spans in a grid |
| Copy link | copies the card's URL; with a sharing backend, Share… manages access |
| Watch | with a notifications backend, notifies you when others change the card |
| Move to… | picks a new parent |
| Duplicate (`Ctrl/Cmd+D`) | copies the card and its subtree beside it |
| Archive | where an ancestor keeps an archive, moves the card there |
| History | lists the card's changes and restores an earlier version |
| Settings | the card's settings view |
| Delete | moves the card to the trash |

Items appear only where they apply; the root cannot be moved or deleted.

### Move and reorder

- Drag a tile within its parent to reorder it (`Alt+Shift+←/→` from the keyboard), onto another
  tile to move it inside, or onto a crumb to move it up.
- Rest a dragged card on a crumb and the workspace zooms there so you can drop deeper. Cancel the
  drag (`Escape`) and the view returns to where it started.
- Or use Move to… in the card menu.

### Select several cards

`Ctrl/Cmd+click`, `Shift+click` or `Space` select sibling cards in the panel's tree and in layout
rows. The bulk bar and the card menu then offer the actions that apply to all of them (Move to…,
Duplicate, Archive, Delete and a type's batch actions), each as one undo step. `Escape` clears
the selection.

### Undo

`Ctrl/Cmd+Z` undoes the last change to the workspace (inside a text field, typing), and
`Ctrl/Cmd+Shift+Z` redoes it until you change something else. Toasts for deletes and archives carry
an Undo button. The Activity card lists recent changes and who made them.

## Layouts

A container shows its children in the layout picked in its Settings view:

| Layout | Shows |
| --- | --- |
| Grid | tiles; a tile can span several columns and rows |
| Icons | every card as an icon cell |
| List | one row per card: icon, title, summary |
| Table | one row per card, one column per field; a header sorts |
| Tabs | a tab per card, the active card open below the tabs |
| Board | a lane per value of a chosen field; dragging a card to a lane sets the value |
| Calendar | a month, each card on the day of a chosen date field |
| Timeline | a bar per card from a start to an end date |
| Canvas | tiles where you put them, overlapping if you like; drag a tile's move handle |

Board, Calendar and Timeline read fields that the cards' types publish, so they are useful with an
application's card types.

The shell itself has two layouts, Cards and Classic, in the workspace menu under View: Classic
adds a top bar and keeps the navigation panel open.

## Built-in card types

| Type | What it is |
| --- | --- |
| Container | holds other cards; its tile shows the count and sums of its children's numbers |
| Note | plain text; `[[<card id>]]` embeds a live reference to another card |
| Link | points at another card and shows its summary |
| Filtered view | lists cards matching filters, live, in any layout but Tabs and Canvas; its badge is the match count |
| File | an uploaded file with preview and download (needs a backend that stores files) |
| App | a small web app in a sandboxed frame |
| Assistant | a conversation with an AI assistant that works on the cards around it (when the application provides a model) |
| Templates | cards kept here are offered under "New from template" |
| Trash | deleted cards, until they are purged |
| Activity | recent changes, with Undo on the newest |
| Keyboard shortcuts | every shortcut, and the switch for single-key shortcuts |
| Tool approvals | what assistants and apps may do without asking you, and where to take it back |
| Debug | overlays that draw the grid and the spacing, and a command runner |

## Trash and archive

- **Delete** moves a card to the trash and shows a toast with Undo. The trash is a card: open it
  to restore items to where they were, delete them permanently, or empty it.
- Items are purged after the trash's retention period, 30 days by default (1 to 365, set in the
  trash card).
- **Archive** is offered where an application's card type keeps an archive. Archived cards leave
  search and the tree, are never purged, and are restored from the owner card.

## The workspace menu

`⋯` opens the workspace menu:

- **Navigate:** Jump to card, show or hide the panel, Templates, Activity, Keyboard shortcuts, Tool
  approvals, Debug.
- **View:** theme (light, dark, system) and the shell layout.
- **Data:** Export, Export as Markdown, Import.
- **Assistant**, when the application provides one.
- **Status:** whether the workspace is saved and, with a sync backend, synced.

### Export and import

- **Export** downloads the whole workspace as `chlorofil-workspace-YYYY-MM-DD.json`.
- **Export as Markdown** downloads it as one outline.
- **Import** opens the file as a new workspace, or replaces the current one, as you choose; it
  never merges.

Without a backend the workspace lives in this browser's storage only, so an export is the backup.

## Keyboard

`Ctrl/Cmd+/` opens the Keyboard shortcuts card with the full list.

| Key | Where | Action |
| --- | --- | --- |
| `Ctrl/Cmd+K` | anywhere | quick switcher and command palette |
| `Ctrl/Cmd+\` | anywhere | navigation panel |
| `Ctrl/Cmd+/` | anywhere | Keyboard shortcuts card |
| `Escape` | shell | clear the selection, close the panel overlay, else zoom out |
| `Alt+↑` | shell | zoom out |
| `Alt+,` / `Alt+.` | shell | previous / next sibling |
| `Ctrl/Cmd+[` / `Ctrl/Cmd+]` | shell | back / forward |
| `Ctrl/Cmd+Z` | shell | undo |
| `Ctrl/Cmd+Shift+Z` | shell | redo |
| `Enter` / `Space` | tile, row | open |
| `F2` | tile | rename |
| `Ctrl/Cmd+D` | tile | duplicate |
| `Alt+Shift+←/→` | tile | reorder |
| `Shift+F10` | tile, row | card menu |
| `?` | shell, with single keys on | Keyboard shortcuts card |

"Shell" means outside a text field. `Cmd` is the macOS key, `Ctrl` elsewhere.
