# Walkthrough

Seventeen user flows traced through the code. Each step names the file and symbol that does it and
the spec section that defines it. Paths are under `chlorofil-os/src/` unless they start with
`contract/`.

## The model

- **State:** one store holds the card tree, the trash, `ui` and the notice queue (`core/model.ts`,
  `core/store.ts`).
- **Change:** every change is a **tool call** on the command registry (`core/commands.ts`). Callers
  (`ui`, `assistant`, `iframe:<id>`, `external`) differ only in what they see, their scope and what
  needs confirmation (`core/callerPolicy.ts`).
- **Check:** a tool's `canCall` asks `core/rules.ts` / `core/trash.ts` whether the change is
  refused. The UI disables controls with the same `checkCall`.
- **Apply:** the handler dispatches to the reducer (`core/workspace.ts`), the only state transition,
  which path-copies the tree (`core/tree.ts`).
- **Record:** the registry logs an audit entry for every mutating call, and Undo reverses the newest
  one (`core/audit.ts`).
- **Render and save:** selectors drive the views (`core/selectors.ts`); each card renders through
  the view contract with a frozen `ctx` (`core/view.ts`, `core/context.ts`); a debounced save runs
  through a storage adapter (`core/browser/storage.ts`).

## Flows

1. App start · 2. Open, zoom out, Back · 3. Add · 4. Rename · 5. Drag move / copy · 6. Trash · 7.
   Undo and Activity · 8. Link card · 9. Switcher, palette, shortcuts card · 10. Notices and toasts
   · 11. Templates and Markdown export · 12. Assistant turn · 13. Iframe app tool call · 14. Sync
   · 15. Layout, selection and a batch action · 16. Lifecycle: lock, archive, history · 17. Files:
   upload, download, purge, query export

## 1. App start

The user loads the page and sees the stored workspace (or a fresh root) on the stage, focused on the
card the URL hash names.

1. Dev only: `?reset` deletes every `chlorofil:*` localStorage key; `?workspace=<name>` loads
   `/test/e2e/out/workspaces/<name>.json`, checks it as an import, saves it with an import's UI state and
   clears the audit log. Both strip the parameter and the hash — `devParams.ts` `resetIfAsked`,
   `loadWorkspaceIfAsked` ([06-persistence-sync §2.1](../specs/spec/06-persistence-sync.md))
2. Dev builds: the other URL parameters become mount options, e.g. `?maxLoaded=<n>`; the e2e fixture
   types register after the mount — `main.tsx`, `devParams.ts` `optionsAsked`
3. Built-in types registered, root type checked (throws if unregistered), `createBoot` made, React
   root rendered in StrictMode — `mount.tsx` `mountChlorofil`, `builtins/register.ts`
   `registerTypesFor` ([09-architecture §5](../specs/spec/09-architecture.md))
4. Until the boot resolves a blank frame renders; a failed boot shows `BootFailure` with Try again
   and calls `onError` — `state/WorkspaceProvider.tsx` `WorkspaceProvider`
   ([09-architecture §5](../specs/spec/09-architecture.md))
5. Boot (once per page): list the directory (tenant `local`; an empty one gets a first
   workspace), load the last active workspace's `chlorofil:workspace:<id>` (missing/invalid →
   fresh, unreadable → fresh + `unavailable`), a root outside `rootTypes` → fresh, fresh clears
   the audit log and runs `seed` on the first workspace — `shell-common/boot.ts` `createBoot`,
   `shell-common/workspacesBoot.ts` `bootWorkspaces`, `core/browser/storage.ts` `loadWorkspace`,
   `core/browser/workspaces.ts` `createLocalWorkspaceDirectory` ([06-persistence-sync §2.2](../specs/spec/06-persistence-sync.md))
6. Store, audit log and command registry created; `workspace.*`, template and `card.<type>.*` tools
   registered; trash purged now and hourly — `shell-common/workspacesBoot.ts` `bootWorkspaces`,
   `shell-common/bootParts.ts` `registerTools`, `purgeTrash`
   ([07-commands](../specs/spec/07-commands.md), [05-shell §4.6](../specs/spec/05-shell.md))
7. The boot starts the persistence loop before it resolves (debounced save of workspace + audit log;
   never writes when `unavailable`; decision 267) — `shell-common/workspacesBoot.ts`
   `bootWorkspaces` → `core/browser/storage.ts` `createPersistence`
   ([06-persistence-sync §1.1](../specs/spec/06-persistence-sync.md),
   [07-commands §7](../specs/spec/07-commands.md))
8. Shell starts theme sync and hash sync before first paint (URL hash wins over stored `focusId`),
   registers `ui.*` tools, key controller, inbound/outbound events — `shell/Shell.tsx` `Shell`,
   `shell-common/shellModel.ts` `createShellModel`,
   `shell-common/shellToolsController.ts` `createShellToolsController`
   ([05-shell §2.5](../specs/spec/05-shell.md),
   [09-architecture §5](../specs/spec/09-architecture.md))
9. Once `ui.*` tools are registered (`tools.ready`) the layout renders; the stage shows the focused
   card's full view with its children as thumbnails — `shell/layouts.tsx` `LayoutBody`,
   `shell/Stage.tsx` `Stage` ([05-shell §1.1, §1.2](../specs/spec/05-shell.md))

**Check:**

- A stored workspace with the wrong root type is discarded silently (one `console.warn`), not
  refused.
- Seeded cards are not audited, so undo never removes them; the seeded state is saved at once.
- Nothing renders (blank frame, not a spinner) until the boot resolves.

## 2. Open a card, zoom out, browser Back

The user clicks Open on a thumbnail, then Zoom out, then the browser's Back; the stage and the URL
hash follow.

1. Open (`Maximize2`) resolves a link card to its target, then calls `workspace.nav.focus` as `ui`;
   disabled when `canResize` is false — `components/card/CardToolbar.tsx` `CardToolbar`,
   `shell-common/cardActionsController.ts` `createCardActionsController` `open`,
   `shell-common/controls.ts` `openTarget`, `openRefusal`
   ([05-shell §2.1, §4.8](../specs/spec/05-shell.md))
2. Tool dispatches `focus` (the docked card answers `{ docked: true }` instead) —
   `core/tools/navTools.ts` `workspace.nav.focus` ([07-commands §5](../specs/spec/07-commands.md))
3. Reducer: a binned target redirects to its bin (the trash or the archive owner) with `ui.binItem`;
   same focus or docked card = no-op; else sets `focusId`, expands ancestors, updates `recent` —
   `core/workspace.ts` `reduce` case `"focus"` ([01-model §3](../specs/spec/01-model.md))
4. Hash sync sees `focusId` change and assigns `location.hash = #/w/<ws>/c/<uuid>` (one history
   entry); replaces instead when the left card is gone — `core/browser/history.ts` `createHashSync`
   ([05-shell §2.5](../specs/spec/05-shell.md))
5. Stage scrolls to top; focus goes to the tile of the card just left when 1–2 levels out, else the
   H1; live region "Opened `<title>`, level n" — `shell/Stage.tsx` `Stage`,
   `shell-common/stageHeading.ts` `zoomOutTile`, `shell-common/announceController.ts`
   `createAnnounceController` ([05-shell §2.1](../specs/spec/05-shell.md))
6. Zoom out (`Minimize2`, Escape, Alt+↑) calls `workspace.nav.zoomOut`; target is the parent,
   skipping docked ancestors; refused `atTop` on root — `core/tools/navTools.ts`
   `workspace.nav.zoomOut`, `core/selectors.ts` `selectZoomOutTarget`, `core/browser/keys.ts`
   `KEYMAP` ([05-shell §2.1, §2.6](../specs/spec/05-shell.md))
7. Zoom out also pushes a history entry (same watcher as step 4) — `core/browser/history.ts`
   `createHashSync` ([05-shell §2.5](../specs/spec/05-shell.md) decision)
8. Browser Back (or Ctrl/Cmd+[ → `workspace.nav.back` → `history.back()`) fires `hashchange`;
   `applyHash` dispatches `focus` straight on the store without pushing; trash items rewrite to the
   trash's hash, the docked card's hash is replaced by the current focus, unknown ids go to `#/`
   with a "Card not found" toast — `core/browser/history.ts` `applyHash`, `core/tools/navTools.ts`
   `workspace.nav.back` ([05-shell §2.5, §2.6](../specs/spec/05-shell.md))

**Check:**

- Back/Forward and pasted URLs change focus outside the command registry (no tool call, no
  `onToolCalled`); only [05-shell §2.5](../specs/spec/05-shell.md) sanctions this path.
- Zoom out pushes, not replaces, history: Back after zoom-out returns to the child.
- Open on a link card focuses the target, never the link card.

## 3. Add a card with "+"

The user presses Plus on a card; a new child appears last, its tile takes keyboard focus and the
title is in edit mode.

1. Toolbar model decides Plus is shown/disabled and lists addable types: default child type first,
   then registration order, each passing `checkCall("workspace.card.create")`; the templates type
   never — `shell-common/controls.ts` `toolbarModel`, `addChoices`, `addableTypes`
   ([05-shell §4.1, §4.2](../specs/spec/05-shell.md))
2. One entry (types + templates) adds directly; more opens a menu; link entry opens the link picker;
   template entry calls `workspace.template.use` (`useTemplate`, step 3 likewise) —
   `components/card/CardToolbar.tsx` `AddButton`, `shell-common/controls.ts` `addEntries`,
   `shell-common/cardActionsController.ts` `createCardActionsController` `useTemplate`
   ([05-shell §4.2](../specs/spec/05-shell.md), [02-card-types §4](../specs/spec/02-card-types.md))
3. Sets `focusNextAdd` and calls `workspace.card.create { parentId, type? }` as `ui` —
   `shell-common/cardActionsController.ts` `createCardActionsController` `addChild`
   ([07-commands §4](../specs/spec/07-commands.md))
4. `canCall`: title length, HTML-app flag, placement rules (`addChildProblem`: closed, not accepted,
   full, singleton, unknown type) — `core/tools/cardTools.ts` `workspace.card.create`,
   `core/rules.ts` `addChildProblem`, `childTypeOf` ([01-model §3](../specs/spec/01-model.md)
   placement rules)
5. Handler mints the id (`env.newId`) and commits `addChild`; an explicit `title` follows as
   `rename` — `core/tools/cardTools.ts` `workspace.card.create`
   ([01-model §3](../specs/spec/01-model.md))
6. Reducer builds the node: type from `childTypeOf`, `defaultData()`, `defaultCapabilities`,
   `autoTitle: true`, title from `suggestedTitle`; inserted last unless `index` —
   `core/workspace.ts` `reduce` case `"addChild"`, `core/naming.ts` `suggestedTitle`,
   `shell-common/numberedTitle.ts` `numberedTitle`
   ([02-card-types §6](../specs/spec/02-card-types.md))
7. Registry records one audit entry and fires `onToolCalled` — `core/commands.ts` `finish`
   ([07-commands §7](../specs/spec/07-commands.md))
8. Next frame: the new tile is focused and its title enters edit mode (icon, else H1, if no tile);
   `focusId` unchanged; a `ui` `workspace.template.use` is revealed the same way —
   `shell-common/cardActionsController.ts` `toolCalled`, `ADDING_TOOLS`
   ([05-shell §4.2](../specs/spec/05-shell.md))

**Check:**

- Plus never changes the stage; only keyboard focus moves to the new tile.
- A full parent or an empty addable list disables Plus with the reason; `childrenClosed` hides it.
- Template entries in the Plus menu count toward the "more than one → menu" rule.

## 4. Rename a card

The user clicks a thumbnail's footer title or the stage H1, types, and presses Enter or clicks away;
the title changes and stops being automatic.

1. Click on the title (or card menu "Rename" → `ui.card.beginRename` → the bound title's
   `startEditing`) opens the input with the text selected — `components/ui/EditableText.tsx`
   `EditableText`, `components/hooks.ts` `useTitleBinding`, `shell-common/tools/openTools.ts`
   `ui.card.beginRename`, `shell-common/cardActionsController.ts` `createCardActionsController`
   `startRename` ([05-shell §4.3](../specs/spec/05-shell.md))
2. Editable only when `canRename`; `ui.card.beginRename` also refuses cards in trash or read-only —
   `shell/CardTitleBar.tsx` `CardTitleBar`, `components/card/CardThumbnail.tsx` `CardThumbnail`,
   `core/tools/common.ts` `renamable` ([05-shell §4.3](../specs/spec/05-shell.md))
3. The draft is held to 200 characters after trimming (surrounding whitespace is free). Enter or
   blur commits the trimmed draft, unchanged too; whitespace-only reverts without a call; Escape
   cancels and is consumed — `components/ui/EditableText.tsx` `EditableText` `commit`, `handleKey`;
   `core/naming.ts` `capTitleDraft` ([05-shell §4.3, §2.4](../specs/spec/05-shell.md))
4. `workspace.card.rename { cardId, title }` as `ui` — `shell-common/cardActionsController.ts`
   `createCardActionsController` `rename` ([07-commands §5](../specs/spec/07-commands.md))
5. Handler: blank → `blankTitle`; commits `rename` only if the title differs **or** `autoTitle` is
   still true; else returns without a state change (no audit entry) — `core/tools/cardTools.ts`
   `workspace.card.rename` ([05-shell §4.3](../specs/spec/05-shell.md))
6. Reducer applies the same rule, sets the normalised title and `autoTitle: false` —
   `core/workspace.ts` `reduce` case `"rename"`, `core/naming.ts` `normalizeTitle`
   ([01-model §3](../specs/spec/01-model.md), [02-card-types §6](../specs/spec/02-card-types.md))
7. After any tree change, auto-titled link cards retitle to their target — `core/workspace.ts`
   `reducer`, `core/naming.ts` `withLinkTitles`
   ([04-facts-query §6](../specs/spec/04-facts-query.md),
   [02-card-types §6](../specs/spec/02-card-types.md))
8. One audit entry when state changed; save follows via the persistence loop — `core/commands.ts`
   `finish`, `core/browser/storage.ts` `createPersistence`
   ([07-commands §7](../specs/spec/07-commands.md),
   [06-persistence-sync §1.1](../specs/spec/06-persistence-sync.md))

**Check:**

- Unchanged-commit rule: clicking an auto title and blurring without typing pins it (`autoTitle`
  off, one undoable entry); it no longer re-derives on move or copy.
- Renaming a link card pins it too: it stops following its target's title.
- An unchanged commit of a manual title is a successful no-op, not an error.

## 5. Move or copy by drag and drop

The user drags a tile onto another tile's edge, a tile's centre, a crumb or the empty stage; with
Alt held the card is copied instead of moved.

1. A tile is a source when `checkCall` allows a reorder/move or a copy; root, trash items and
   read-only cards never — `components/card/useTileDrag.ts` `useTileDrag`,
   `shell-common/controls.ts` `dragSource` ([03-views §4](../specs/spec/03-views.md))
2. `dragstart` sets `application/x-chlorofil-card` and `effectAllowed = "copyMove"`; the source
   fades one frame later — `shell-common/dragController.ts` `createDragController` `sourceProps`
   ([03-views §4](../specs/spec/03-views.md))
3. On enter/over: zone from pointer x (left 25 % before, right 25 % after, middle nest); plan = move
   or (Alt) copy into the tile's parent at an index, or into the tile / crumb / stage / dock card;
   trash targets plan `workspace.card.trash` (none with Alt) — `shell-common/drop.ts` `dropZone`,
   `dropPlan`, `shell-common/dragController.ts` `tileProps`, `intoProps`
   ([03-views §4](../specs/spec/03-views.md))
4. Validity is `checkCall` on that plan (plus not `notMovable` for trash); invalid →
   `dropEffect = "none"`, valid → `"copy"`/`"move"` and the nest ring or destructive highlight —
   `shell-common/drop.ts` `dropAllowed`, `dropRing`, `shell-common/dragController.ts` `handlers`
   ([03-views §4](../specs/spec/03-views.md))
5. Drop recomputes the plan and calls the tool as `ui` — `shell-common/dragController.ts` `handlers`
   `onDrop` ([03-views §4](../specs/spec/03-views.md))
6. Move: `placeProblem` check; handler skips a same-place move, clamps the index, commits `move` —
   `core/tools/cardTools.ts` `workspace.card.move`, `core/rules.ts` `placeProblem`, `samePlace`
   ([05-shell §4.5](../specs/spec/05-shell.md), [01-model §3](../specs/spec/01-model.md))
7. Reducer `move`: re-derives the title in the new parent when `autoTitle`, else keeps it —
   `core/workspace.ts` `reduce` case `"move"`, `core/naming.ts` `suggestedTitle`
   ([02-card-types §6](../specs/spec/02-card-types.md))
8. Copy: handler mints ids for the whole subtree and commits `copy`; reducer deep-copies
   (`copyData`/clone), re-points internal links, titles the top card by `suggestedTitle` if
   `autoTitle`, else `copyTitle` ("X (copy)", "X (copy 2)"…) — `core/tools/cardTools.ts`
   `workspace.card.copy`, `core/workspace.ts` `reduce` case `"copy"`, `core/tree.ts` `copySubtree`,
   `core/naming.ts` `copyTitle` ([05-shell §4.9](../specs/spec/05-shell.md))
9. Focus and history unchanged; success toast ("Moved … to …" / "Copied N cards") with Undo for that
   audit entry — `shell-common/announceController.ts` `createAnnounceController`,
   `shell-common/toasts.ts` `undoNotice` ([05-shell §5](../specs/spec/05-shell.md),
   [07-commands §7](../specs/spec/07-commands.md))

**Check:**

- An edge drop beside a tile in another parent is a cross-parent move to that index, not a reorder.
- Copy into the source itself or a descendant is allowed (Alt); move there is not.
- A drop is checked by the same `checkCall` as the Move picker; there are no drag-specific rules.

## 6. Trash, restore, auto-purge, delete for good

The user deletes a card: with a trash it moves there silently with an Undo toast; from the trash
view they restore it, delete it for good or empty the trash; expired items vanish on their own.

1. Delete (toolbar, card menu, palette) calls `requestDelete`, which picks the tool with
   `deleteToolFor`: `workspace.card.trash` while a trash exists and the card is neither the trash
   nor in it, else `workspace.card.delete` — `shell-common/cardActionsController.ts`
   `createCardActionsController` `requestDelete`, `shell-common/controls.ts` `deleteToolFor`
   ([05-shell §4.6](../specs/spec/05-shell.md))
2. No trash: a leaf whose `data` deep-equals `defaultData()` with no inbound link deletes without a
   dialog; anything else, and every permanent delete of a trash item or the empty trash card, opens
   `DeleteDialog` — `shell-common/controls.ts` `deletesWithoutAsking`, `shell/dialogs.tsx`
   `DeleteDialog` ([05-shell §4.6](../specs/spec/05-shell.md))
3. `workspace.card.trash` checks `trashProblem` (no trash, root, trash itself, `alreadyInTrash` /
   `alreadyArchived`, `notDeletable` or `locked`, a card holding the trash, a locked parent), then
   the reducer moves the card to the end of the trash with
   `binned = { bin: "trash", from, index, at }` and repairs `ui` — `core/tools/trashTools.ts`
   `workspace.card.trash`, `core/trash.ts` `trashProblem`, `core/workspace.ts` `reduce` case
   `"trash"` ([01-model §3](../specs/spec/01-model.md), [05-shell §4.6](../specs/spec/05-shell.md))
4. The registry logs one audit entry (top card's snapshot, `binned` included); the shell posts a
   success toast "Moved … to the trash" with Undo instead of a live-region line — `core/commands.ts`
   `finish`, `core/audit.ts` `touchedBy`, `shell-common/toasts.ts` `undoNotice`
   ([07-commands §7](../specs/spec/07-commands.md), [05-shell §5](../specs/spec/05-shell.md))
5. Trash full view lists items with Restore / Delete permanently and Empty trash; its buttons go
   through `ctx.bin.restore` / `remove` / `empty`, each a `ui` registry call; Delete permanently and
   Empty trash confirm in a native `<dialog>` inside the view first — `builtins/trash.ts`
   `trashFull`, `builtins/binList.ts`, `core/context.ts` `onItem`
   ([02-card-types §4](../specs/spec/02-card-types.md), [05-shell §4.6](../specs/spec/05-shell.md))
6. Restore: `restorePlace` returns `binned.from` at the clamped index among its live children if
   `arrivalProblem` passes, else the end of the bin's owner (root for the trash), else the owner's
   refusal; a singleton clash refuses with no fallback; the reducer moves it back and clears
   `binned`; logged and undoable — `core/tools/trashTools.ts` `workspace.card.restore`,
   `core/trash.ts` `restorePlace`, `core/workspace.ts` case `"restore"`
   ([01-model §3](../specs/spec/01-model.md), [05-shell §4.6](../specs/spec/05-shell.md))
7. Delete for good: `workspace.card.delete` passes `deleteProblem` only for a direct bin item (trash
   or archive) or the empty trash card; `workspace.trash.empty` removes every item in one
   `applyRecords`; `onDelete` hooks run after commit; `touchedBy` returns nothing for cards in a
   bin, so neither is logged or undoable — `core/tools/cardTools.ts` `workspace.card.delete`,
   `core/trash.ts` `deleteProblem`, `core/tools/trashTools.ts` `removeItems`, `core/audit.ts`
   `touchedBy` ([05-shell §4.6](../specs/spec/05-shell.md),
   [07-commands §7](../specs/spec/07-commands.md))
8. Auto-purge: boot calls `workspace.trash.purge` once after load (saves if it removed anything),
   then every hour via `setInterval`; purge removes trash items whose `binned.at` + `retentionDays`
   ≤ now (archives never purge) — `shell-common/bootParts.ts` `purgeTrash` / `PURGE_INTERVAL_MS`,
   `core/trash.ts` `expiredItems` ([05-shell §4.6](../specs/spec/05-shell.md))
9. Announcements: the boot purge via `purgedAnnouncement`, hourly purges, restores and permanent
   deletes via `trashText` in the live region — `shell-common/announceController.ts`
   `createAnnounceController`, `shell-common/announce.ts` `trashText`
   ([05-shell §4.6, §6.1](../specs/spec/05-shell.md))

**Check:**

- With a trash, Delete never confirms; only permanent deletes (trash item, Empty trash, empty trash
  card) do.
- Restore is not a move: `from`'s locks and the card's `canMoveOut` are ignored; a refused `from`
  falls back to root.
- Purge is silent (no dialog) and not undoable; the trash is the only undo window for it.

## 7. Undo and the Activity card

The user presses Ctrl/Cmd+Z, a toast's Undo or an Activity row's Undo, and the newest change on this
device is reversed or refused with a warning toast.

1. Every mutating call whose dispatch touched cards appends
   `{ id, caller, tool, args, before, after }` to the audit log; `setData` on the same card by the
   same caller within 1 s coalesces; `ui`-only actions (`notify`, theme, panel…) touch nothing and
   are not logged — `core/commands.ts` `finish`, `core/audit.ts` `touchedBy` / `AuditLog.record`
   ([07-commands §7](../specs/spec/07-commands.md))
2. Ctrl/Cmd+Z (outside editable targets; no binding while a modal is open) runs the `undo` binding;
   on a `changedSince` refusal it calls the tool anyway so the refusal reaches the shell —
   `core/browser/keys.ts` `KEYMAP` `undo`, `createKeyController` `run`
   ([05-shell §6.2](../specs/spec/05-shell.md), [07-commands §7](../specs/spec/07-commands.md))
3. `canCall`: `newestUndoable` (newest entry not undone and not itself an undo), else
   `nothingToUndo`; with `entryId`, `notNewest` unless that entry is the newest; `undoOutsideScope`
   for a scoped caller; then `planUndo` — `core/tools/historyTools.ts` `workspace.undo`,
   `core/audit.ts` `newestUndoable` ([07-commands §5, §7](../specs/spec/07-commands.md))
4. "Changed since": every `after` snapshot must still equal the card, cards the entry deleted must
   still be gone, cards it created must not have gained children; otherwise `CHANGED_SINCE` —
   `core/audit.ts` `planUndo` ([07-commands §7](../specs/spec/07-commands.md))
5. Handler commits `applyRecords` with the `before` snapshots and deletes the created tops (a
   forward mutation, synced like any edit), marks the entry `undoneBy`, logs its own non-undoable
   `workspace.undo` entry — `core/tools/historyTools.ts` `workspace.undo` handler, `core/audit.ts`
   `markUndone` ([07-commands §7](../specs/spec/07-commands.md))
6. The shell announces "Undid …" in the live region, or posts a warning toast with the refusal text
   — `shell-common/announceController.ts` `createAnnounceController`, `shell-common/announce.ts`
   `undoAnnouncement` ([05-shell §5](../specs/spec/05-shell.md))
7. Activity: workspace menu or palette call `ui.activity.open` (every shell) → `openSystemCard`
   focuses the `activity` card, creating it under the root first → its views read `ctx.activity`,
   the shell's `activityFeed` (this device's log, or the backend's feed) —
   `shell-common/tools/systemCardTools.ts`, `shell-common/activity.ts`, `builtins/activity.ts`,
   `shell-common/shellModel.ts` ([05-shell §5.2](../specs/spec/05-shell.md))
8. `localActivity.list` calls `workspace.history.list` (≤ 50, newest first, cards with titles,
   `undoable` true only on the entry undo would reverse now) and maps callers to actors; `subscribe`
   refreshes on any call that recorded an `auditId` — `shell-common/activity.ts` `ActivitySource`,
   `localActivity`, `historyEntries`, `actorOf`, `core/tools/historyTools.ts`
   `workspace.history.list` ([05-shell §5](../specs/spec/05-shell.md),
   [07-commands §5](../specs/spec/07-commands.md))
9. The activity card's full view shows time, actor, tool title and the touched cards as links
   (plain text if gone; a link focuses the card); Undo on the `undoable` row calls
   `workspace.undo { entryId }` — `builtins/activity.ts`, `shell-common/activity.ts` `undoEntry`
   ([05-shell §5](../specs/spec/05-shell.md))

**Check:**

- Undo is strictly LIFO: an older entry is never undoable directly, even if it touches unrelated
  cards (`notNewest`).
- An undo is not itself undoable. Redo (`workspace.redo`, `Ctrl/Cmd+Shift+Z`) applies the entry the
  newest undo reversed again, until any other change ends it (`nothingToRedo`)
  ([07-commands §7.2](../specs/spec/07-commands.md)).
- Without a backend feed, Activity reads only this device's audit log; with one
  (`ActivitySource`), Undo is still local.

## 8. Link card

The user picks "Link to existing card…", chooses a target, and gets a link tile showing the target,
or "In trash", or "Target deleted" with a "Delete link" action.

1. "Link to existing card…" comes from the container's recommended actions (while `link` is
   registered) or Plus; both call `ui.linkPicker.open { parentId }`, `canCall` =
   `addChildProblem(parentId, "link")` — `shell-common/containerActions.ts`,
   `shell-common/controls.ts` (Plus `linkExisting`), `shell-common/tools/openTools.ts`
   `ui.linkPicker.open` ([04-facts-query §6](../specs/spec/04-facts-query.md),
   [05-shell §4.2](../specs/spec/05-shell.md))
2. The picker opens in link mode (no Move/Copy toggle; rows under the trash are skipped); choosing a
   row calls `workspace.card.create { parentId, type: "link", data: { target: { ref: targetId } } }`
   — `components/MovePicker.tsx` `MovePicker`, `shell-common/picker.ts` `pickerCall`
   ([04-facts-query §6](../specs/spec/04-facts-query.md),
   [05-shell §4.5](../specs/spec/05-shell.md))
3. Create refuses a missing target (`resolveLink`) and stores the target resolved through links
   (`storedData` → `linkTargetFor`), refusing a link to itself — `core/rules.ts` `addChildProblem`,
   `storedData`, `core/links.ts` `linkTargetFor`, `core/workspace.ts` case `"addChild"`
   ([04-facts-query §6](../specs/spec/04-facts-query.md))
4. After every tree change the reducer retitles auto-titled links after their target —
   `core/workspace.ts` `reducer`, `core/naming.ts` `withLinkTitles`, `core/links.ts`
   `staleLinkTitles` ([04-facts-query §6](../specs/spec/04-facts-query.md),
   [02-card-types §6](../specs/spec/02-card-types.md))
5. Views read `ctx.link` = `selectLinkTarget`: `ok` (meta, home path, summary), `inBin` (target or
   an ancestor in the trash or an archive; `archived` tells which), `missing` (target gone;
   `trashId` set when the link itself is outside a trash) — `core/links.ts` `selectLinkTarget`,
   `LinkTarget` ([04-facts-query §6](../specs/spec/04-facts-query.md))
6. Thumbnail and full view render the three states: target heading + summary + "Open target"; "In
   trash" ("Archived" in an archive) `warning` + `inTrashBody`; "Target deleted" `danger` —
   `builtins/link.ts` `linkThumbnail`, `linkFull`
   ([04-facts-query §6](../specs/spec/04-facts-query.md))
7. Open (tile Maximize2 / Enter / "Open target") focuses the resolved target; for a binned target
   `focus` lands on its bin with `ui.binItem` highlighting it —
   `shell-common/cardActionsController.ts` `createCardActionsController` `open`,
   `shell-common/controls.ts` `openTarget` ([04-facts-query §6](../specs/spec/04-facts-query.md),
   [01-model §3](../specs/spec/01-model.md))
8. A broken link's recommended action "Delete link" calls `workspace.card.trash` when
   `ctx.link.trashId` is set, else `workspace.card.delete`; no dialog, since `ui` callers never get
   the registry confirmation; undoable either way — `builtins/link.ts` `deleteLink`,
   `linkType.recommendedActions`, `core/callerPolicy.ts` `needsConfirmation`
   ([04-facts-query §6](../specs/spec/04-facts-query.md),
   [05-shell §4.6](../specs/spec/05-shell.md))
9. Retarget is a type action `card.link.retarget`; the reducer runs its data through `storedData`
   like any `setData` — `builtins/link.ts` `linkType.actions.retarget`, `core/workspace.ts` case
   `"runCardAction"` ([04-facts-query §6](../specs/spec/04-facts-query.md),
   [07-commands §5](../specs/spec/07-commands.md))

**Check:**

- The broken-link Delete lives in the recommended-actions strip above the full view, not inside
  `linkFull` itself.
- A link targeting a link is silently flattened to the final target; `retarget` does not check the
  target exists (shown as broken instead).

## 9. Quick switcher, command palette and shortcuts card

The user presses Ctrl/Cmd+K to jump to a card or run a command, and `?` or Ctrl/Cmd+/ to see every
shortcut.

1. Ctrl/Cmd+K (global), the top bar, the panel's "Jump to…" and the workspace menu call
   `ui.switcher.open { query? }`, which sets the shell's `switcher` state and mounts `QuickSwitcher`
   — `core/browser/keys.ts` `KEYMAP` `switcher`, `shell-common/tools/openTools.ts`
   `ui.switcher.open`, `shell-common/switcherController.ts` `open` ([05-shell §2.7](../specs/spec/05-shell.md))
2. Empty query: Recent (`ui.recent`), then Pinned minus Recent, else `strings.searchHint` —
   `shell-common/switcher.ts` `switcherGroups` ([05-shell §2.7](../specs/spec/05-shell.md))
3. Typed query: `workspace.search { content: true, limit: 20 }` as `ui`; titles ranked by match
   rank, Recent position, depth, tree order; trash and templates subtrees skipped; content matches
   use `describe(data)` with snippets — `shell-common/switcherController.ts` `search`,
   `core/tools/searchTool.ts` `workspace.search`, `core/search.ts` `searchTitles` / `searchContent`
   ([05-shell §2.7, §7](../specs/spec/05-shell.md))
4. Commands: every `ui` tool not `UNLISTED`, `checkCall`-passing with the focused card as
   `cardId`/`parentId`, enum tools expanded per value, current theme/layout and `never` controls
   hidden, templates appended; 10 after cards, 30 after `>` — `shell-common/switcher.ts`
   `switcherCommands`, `core/palette.ts` `paletteCommands`, `UNLISTED`
   ([05-shell §7](../specs/spec/05-shell.md))
5. Groups: "Cards", "In content", "Commands"; Up/Down wrap, Enter chooses, "N results" announced 500
   ms after typing — `shell-common/switcher.ts` `switcherGroups`, `shell-common/switcherController.ts`
   `ANNOUNCE_MS` ([05-shell §2.7](../specs/spec/05-shell.md))
6. Choosing a card closes and calls `workspace.nav.focus`, then focuses the stage H1; a command with
   extra required fields opens `CommandForm`; Delete, Empty trash and Rename go through
   `requestDelete` / `requestEmptyTrash` / `beginRename` so their dialogs and inline edit run —
   `shell-common/switcherController.ts` `choose`, `runCommand`
   ([05-shell §7, §4.6](../specs/spec/05-shell.md))
7. Shortcuts card: `?` (Shift, not in editable targets) and Ctrl/Cmd+/ (global) call
   `ui.shortcuts.open`, as do the workspace menu and palette; it focuses the singleton `shortcuts`
   card, creating it under the root first when none is live — `core/browser/keys.ts` `KEYMAP`
   `shortcuts`, `shell-common/tools/systemCardTools.ts` `openSystemCard`
   ([05-shell §5.4, §6.2](../specs/spec/05-shell.md))
8. The card's rows are generated from `KEYMAP` plus the shell's own chords (Enter/Space, Shift+F10,
   Alt+Shift+↑/↓), grouped Navigation / Editing / Panels, with ⌘ ⌥ ⇧ on Apple; the single-key
   shortcuts checkbox sits above them (`ctx.singleKeys`) — `shell-common/shortcuts.ts`
   `shortcutSections`, `builtins/shortcuts.ts` `shortcutsFull`
   ([05-shell §5.4](../specs/spec/05-shell.md))

**Check:**

- One dialog serves switcher and palette; `>` switches to commands only.
- Global keys are ignored while any `aria-modal` dialog is open, so `?` / Ctrl+K do nothing inside
  the switcher or another dialog.

## 10. Notices and toasts

A card, the assistant or the shell posts a notice; it appears as a toast bottom right, clears after
5 s unless hovered or focused, and may carry an action such as Undo.

1. `ui.notify { level, text, action?, sticky?, cardId? }` (exposed to `ui`, `assistant`) builds a
   `Notice` with `source: "local"` and the poster's `caller` when not `ui`, and dispatches `notify`
   — `shell-common/tools/noticeTools.ts` `registerNoticeTools` `ui.notify`
   ([05-shell §5](../specs/spec/05-shell.md), [07-commands §5](../specs/spec/07-commands.md))
2. The reducer appends to `state.notices`, keeping the newest `MAX_NOTICES` (3); `notify` /
   `dismissNotice` are `ui` actions, so never audited, persisted or synced — `core/workspace.ts`
   cases `"notify"` / `"dismissNotice"`, `core/model.ts` `MAX_NOTICES`, `core/access.ts`
   `isUiAction` ([05-shell §5](../specs/spec/05-shell.md))
3. A view posts through `ctx.notify` (all sizes; adds its own `cardId`); an iframe app through
   `chlorofil/notify` (no action) — `core/context.ts` `notify`, `core/browser/appHost.ts`
   ([03-views §1](../specs/spec/03-views.md), [02-card-types §5.2](../specs/spec/02-card-types.md))
4. Shell notices go through `notify` in a microtask: "Card not found", expired share link and
   refused undo as warnings — `shell-common/toasts.ts` `notify`, `shell-common/toastController.ts`
   `notify`, `shell-common/announceController.ts` ([05-shell §5](../specs/spec/05-shell.md))
5. A `ui` trash, move or copy that logged an entry becomes a success toast with the
   [05-shell §6.1](../specs/spec/05-shell.md) sentence and action
   `workspace.undo { entryId: auditId }` — `shell-common/toasts.ts` `undoNotice`, `UNDOABLE_TOOLS`
   ([05-shell §5](../specs/spec/05-shell.md))
6. Sync's dropped local edits (warning) and refused mutations (error) post once per list change —
   `shell-common/toasts.ts` `watchSyncNotices` ([05-shell §5](../specs/spec/05-shell.md),
   [06-persistence-sync §7](../specs/spec/06-persistence-sync.md))
7. `ToastStack` renders the queue newest last in `<section aria-live="polite">`, an error toast
   `role="alert"`, each with text, action and Dismiss (`ui.notify.dismiss`) — `shell/ToastStack.tsx`
   `ToastStack`, `Toast`, `shell-common/toasts.ts` `toastRole`, `dismiss`
   ([05-shell §5](../specs/spec/05-shell.md))
8. The action button is `aria-disabled` while `checkCall` refuses (an Undo whose entry is no longer
   newest); pressing runs the call as the posting caller, then dismisses — `shell-common/toasts.ts`
   `actionBlocked`, `runAction` ([05-shell §5](../specs/spec/05-shell.md))
9. Non-sticky toasts dismiss after `TOAST_MS` (5 s) of unheld time; hover and focus each hold the
   clock — `shell-common/toasts.ts` `createToastTimers`, `TOAST_MS`
   ([05-shell §5](../specs/spec/05-shell.md))

**Check:**

- At most 3 notices; a 4th silently drops the oldest even if it is sticky or holds an Undo.
- A toast's action runs as the poster's caller (an assistant's notice action is an assistant call,
  with its confirmation rules).

## 11. Templates and Markdown export

The user picks "Templates" in the workspace menu, puts cards in it, then adds a copy through "New
from template ▸ `<title>`" in Plus or the palette, and downloads the workspace as one `.md` outline.

1. Workspace menu "Templates" focuses the templates card, first creating it under the root with
   `workspace.card.create` (caller `ui`) when there is none — `shell/WorkspaceMenu.tsx`
   `useWorkspaceMenu` → `shell-common/tools/templateTools.ts` `openTemplates`;
   `core/tools/templateTools.ts` `selectTemplates`
   ([02-card-types §4](../specs/spec/02-card-types.md))
2. The type is a root-only singleton that cannot move out or be copied, and Plus never offers it —
   `builtins/templates.ts` `templatesType` (`singleton`, `defaultCapabilities`); `core/rules.ts`
   `arrivalProblem`; `shell-common/controls.ts` `addableTypes`
   ([02-card-types §4](../specs/spec/02-card-types.md), [01-model §3](../specs/spec/01-model.md))
3. Plus lists the card's types, then one entry per template that
   `checkCall("workspace.template.use")` accepts there — `shell-common/controls.ts`
   `templateChoices`, `addEntries`; `components/card/CardToolbar.tsx` `AddButton`
   ([05-shell §4.2](../specs/spec/05-shell.md))
4. The palette appends the same entries after the matching tools — `shell-common/switcher.ts`
   `switcherCommands`, `templateCommands`; run by `shell-common/switcherController.ts`
   `runCommand` through `useTemplate`, so the copy takes focus and title edit as Plus's does
   ([02-card-types §4](../specs/spec/02-card-types.md),
   [05-shell §7, §4.2](../specs/spec/05-shell.md))
5. `workspace.template.use` refuses `notATemplate` unless `templateId` is a direct child of the
   templates card, then runs the copy's own precondition for the destination. The registry's scope
   step sees only `parentId`, so a scoped caller (the assistant) may use a template outside its
   scope; `workspace.card.copy` still checks its `cardId` — `core/tools/templateTools.ts`
   `registerTemplateTools` `canCall`, `templateOrReason`; `core/tools/cardTools.ts` `copyProblem`
   ([07-commands §4, §5](../specs/spec/07-commands.md))
6. The handler commits the copy as `workspace.card.copy` does: new ids for the whole subtree, the
   reducer's `copy` case inserts it, `copyData` and auto-naming apply, and one audit entry under
   `workspace.template.use` covers the copy — `core/tools/cardTools.ts` `copyCard`;
   `core/workspace.ts` reducer case `copy`; `core/tree.ts` `copySubtree`
   ([05-shell §4.9](../specs/spec/05-shell.md), [02-card-types §6](../specs/spec/02-card-types.md),
   [07-commands §7](../specs/spec/07-commands.md))
7. Exclusions: search and the switcher stop at the templates card but still match the card itself
   (`core/search.ts` `searchTree`); the templates card's `summarize` returns no `facts`, so rollups
   skip it (`builtins/templates.ts` `summarize`)
   ([02-card-types §4](../specs/spec/02-card-types.md),
   [04-facts-query §1.2](../specs/spec/04-facts-query.md), [05-shell §7](../specs/spec/05-shell.md))
8. "Export as Markdown" calls `workspace.export.markdown`, which returns the outline as a file
   result; the shell downloads a `ui` call's file — `shell/WorkspaceMenu.tsx` `useWorkspaceMenu`;
   `shell-common/tools/transfer.ts` `registerTransferTools`; `shell-common/tools/fileTools.ts`
   `downloadFileResults`; `core/browser/download.ts` `downloadFile`
   ([06-persistence-sync §3](../specs/spec/06-persistence-sync.md),
   [07-commands §5](../specs/spec/07-commands.md))
9. Outline: one heading per card down to depth 6, deeper cards as nested list items, link cards as
   anchor links, trash and templates subtrees skipped — `shell-common/tools/markdown.ts`
   `workspaceMarkdown`, `slug`, `escape`
   ([06-persistence-sync §3](../specs/spec/06-persistence-sync.md))

**Check:**

- There is no template flag: a template is whatever sits directly under the templates card, deeper
  cards included as part of it.
- Using a template makes a full copy; later edits to the template do not reach it.
- The Markdown export always covers the whole workspace; there is no subtree export.

## 12. One assistant turn

The user types into an assistant card (opened or docked) and presses Send. Text streams in, each
tool call shows as a row with a status, destructive or bulk changes ask first, and mutating rows
offer Undo.

1. `send` refuses with a "busy" or "unavailable" notice when another turn is running on the page or
   there is no provider; else it adds the user message and takes the queued app messages for this
   card — `core/assistant/loop.ts` `createAssistantSession` `send`;
   `core/assistant/appInbox.ts` `createAppInbox` `takeMessages`
   ([08-assistant §2](../specs/spec/08-assistant.md),
   [02-card-types §5.2](../specs/spec/02-card-types.md))
2. Scope: the card's parent, set as the registry's assistant scope for the turn —
   `core/assistant/loop.ts` `scopeRoot`, `host.setScope` → `builtins/assistantView.ts` `holderFor` →
   `shell-common/workspacesBoot.ts` `assistantScope` → `core/callerPolicy.ts` `scopeOf`, `inScope`
   ([08-assistant §3](../specs/spec/08-assistant.md))
3. Context ≤ 16KB is built from the scope root (describe, path, ≤ 50 children, the stage card when
   it lies inside the scope, the card types) plus `apps`: the app model contexts (`contexts`), then
   the forwarded messages. Owner-written parts go in `untrusted` blocks —
   `core/assistant/context.ts` `buildContext`, `cardEntry`, `untrusted`
   ([08-assistant §3, §6](../specs/spec/08-assistant.md))
4. Tools: `listTools("assistant")`, keeping `card.<type>.*` only for types present in the scope,
   with a type enum on `workspace.card.create` and names mapped for the model —
   `core/assistant/loop.ts` `toolsFor`, `withTypeEnum`; `core/assistant/names.ts` `toModelName`
   ([08-assistant §2](../specs/spec/08-assistant.md),
   [07-commands §3](../specs/spec/07-commands.md))
5. Provider: `providerFor` picks the mount option's provider. The HTTP provider POSTs
   `{messages, tools, context}` to `…/assistant/turns` and parses the SSE events. In dev,
   `?assistant=dev` points it at `/dev-assistant`, where `contract/dev/assistant.mjs` `handle` →
   `turnEvents` (a provider call: `anthropicTurn` or `openaiTurn`) only proposes calls —
   `core/browser/providers/http.ts` `createHttpProvider`, `providerFor`;
   `shell-common/assistantOffer.ts` `devAssistant`, `assistantSourceOptions`
   ([08-assistant §5](../specs/spec/08-assistant.md))
6. Each proposed call becomes a row and runs as `registry.callTool(name, args, "assistant")`. The
   registry checks exposure, schema and scope (a card argument outside the scope gives
   `outsideScope`), then destructive tools go through `confirmThenExecute` → `ToolConfirmDialog` —
   `core/assistant/loop.ts` `rowFor`, `run`; `core/commands.ts` `check`, `callTool`,
   `confirmThenExecute`; `core/callerPolicy.ts` `needsConfirmation`;
   `shell-common/dialogController.ts` `createDialogController` (`setConfirmHandler`)
   ([07-commands §4](../specs/spec/07-commands.md),
   [08-assistant §6](../specs/spec/08-assistant.md))
7. At the 6th mutating call of the turn, one bulk confirmation ("N more changes", N = the mutating
   calls left in this response) runs through `registry.confirm`. A decline marks that call and the
   rest `declined` and ends the turn. Budget: 25 calls per turn —
   `core/assistant/loop.ts` `BULK_AFTER`, `MAX_TOOL_CALLS`; `builtins/assistantView.ts` `holderFor`
   `confirmBulk` ([08-assistant §2, §6](../specs/spec/08-assistant.md))
8. Each result goes back to the model as `{untrusted, source: "tool:<name>", content}`, cut to 2,000
   characters. Responses with tool calls loop back to step 3. The conversation is saved after each
   mutating call and at the end of the turn through the unaudited `card.assistant.record` (caller
   `ui`), trimmed to 64KB — `core/assistant/loop.ts` `answer`, `trimConversation`;
   `builtins/assistant.ts` `record` (`audited: false`)
   ([08-assistant §1, §2](../specs/spec/08-assistant.md))
9. Undo on a row is offered only while that row's audit id is the newest undoable entry in
   `workspace.history.list`. It runs `workspace.undo` as `ui` and marks the row "Undone" in the
   transcript — `core/assistant/loop.ts` `canUndo`, `readNewest`, `undo`;
   `core/tools/historyTools.ts` `workspace.undo` ([08-assistant §1](../specs/spec/08-assistant.md),
   [07-commands §7](../specs/spec/07-commands.md))

**Check:**

- Only one turn runs per page, because the registry has a single assistant scope. A second assistant
  card that sends during a turn gets the "busy" notice.
- Context holds only the scope root, its children and the stage card; the model reaches deeper cards
  through tools.
- A destructive call during a bulk-approved turn still gets its own confirmation, so it asks twice.

## 13. An iframe app card calling a tool

The user opens an app card. Its sandboxed page reads and writes its own state through tools, can
show a toast, and sends messages or model context to a docked assistant.

1. The full view mounts one frame. With no `sandboxOrigin` it uses `sandbox="allow-scripts"`, inline
   HTML as `srcdoc` with its CSP, or `src`. With a proxy origin it uses
   `allow-scripts allow-same-origin` on `sandbox-proxy.html`, which gets the document after
   `sandbox-proxy-ready`. The handshake times out after 5s — `core/browser/appHost.ts`
   `appFullView`, `withCsp`; `builtins/appView.ts` `appFull`
   ([02-card-types §5.3, §5.2](../specs/spec/02-card-types.md))
2. The proxy origin is accepted only as an http(s) origin other than the shell's —
   `core/browser/appBridge.ts` `proxyOrigin` ([02-card-types §5.3](../specs/spec/02-card-types.md))
3. Message checks: the host drops any message whose `event.source` is not this frame's
   `contentWindow`, whose `event.origin` doesn't match in proxy mode, or that isn't JSON-RPC 2.0.
   Ids in params never pick the card — `core/browser/appHost.ts` `appFullView` (`message` listener),
   `answer` ([02-card-types §5.3](../specs/spec/02-card-types.md))
4. One bridge per mount, bound to caller `` `iframe:${id}` ``, is created with the shell model —
   `core/browser/appBridge.ts` `createAppBridges`; `shell-common/shellModel.ts` `createShellModel`
   ([02-card-types §5.4](../specs/spec/02-card-types.md))
5. `tools/list` lists only tools exposed to `iframe` whose names start with `card.<own type>.` —
   `core/browser/appBridge.ts` `listTools`; `core/callerPolicy.ts` `visibleTo`;
   `core/tools/cards.ts` `registerAction` (`def.iframe` adds `iframe` to `exposedTo`)
   ([02-card-types §5.4](../specs/spec/02-card-types.md),
   [07-commands §4](../specs/spec/07-commands.md))
6. `tools/call` runs `registry.callTool(name, { cardId: id, ...args }, "iframe:<id>")`. The scope
   step refuses any other `cardId` (`inScope`: id === scope), and only destructive tools confirm.
   `card.app.setSource` leaves out `iframe` — `core/browser/appBridge.ts` `callTool`;
   `core/callerPolicy.ts` `inScope`, `needsConfirmation`; `core/iframeCardType.ts`
   `appStateActions`; `builtins/app.ts` `setSource` `exposedTo`
   ([02-card-types §5.4](../specs/spec/02-card-types.md))
7. Calls of this card's tools by other callers reach the frame as `tool-input` / `tool-result`,
   queued until `initialized` — `core/browser/appBridge.ts` `onToolCall`; `core/browser/appHost.ts`
   `appFullView` ([02-card-types §5.2](../specs/spec/02-card-types.md))
8. `chlorofil/notify` checks the level and requires non-empty text (cut to 500 characters), then
   calls `ui.notify` with the card's id as caller `ui`, which shows a toast. A bad level or empty
   text gets `{isError: true}` — `core/browser/appHost.ts` `answer`; `core/browser/appBridge.ts`
   `notify`; `shell-common/tools/noticeTools.ts` `ui.notify`
   ([02-card-types §5.2](../specs/spec/02-card-types.md), [05-shell §5](../specs/spec/05-shell.md))
9. `ui/message` / `ui/update-model-context` keep only `content` / `structuredContent` and post them
   to the docked assistant card when that card's parent subtree contains the app. Otherwise the app
   gets `{isError: true}` — `core/browser/appHost.ts` `forwardedContent`;
   `core/browser/appBridge.ts` `forward`, `forwardTarget`
   ([02-card-types §5.2](../specs/spec/02-card-types.md))
10. The inbox cuts each content to 2,000 characters. Messages queue (newest 5) for the next turn. A
    model context replaces the previous one and is dropped when the view unmounts (`forget`).
    Nothing starts a turn — `core/assistant/appInbox.ts` `createAppInbox` `post`, `forget`
    ([02-card-types §5.2](../specs/spec/02-card-types.md),
    [08-assistant §5](../specs/spec/08-assistant.md))

**Check:**

- Forwarding goes only to the docked assistant. An assistant card opened on the stage, or one whose
  scope doesn't contain the app, gets nothing, and the app sees `{isError: true}`.
- `iframe` callers confirm destructive tools only. `setState` is idempotent, so an app can overwrite
  its own state without asking.

## 14. Sync: a local edit goes out, a remote edit comes in

The user edits a card while connected to an L2/L3 backend. The edit is pushed, another device's edit
appears without a reload, and a same-field clash shows "N conflicts", which opens Keep mine / Keep
theirs.

1. The edit dispatches through a tool as usual. The persistence loop marks the state dirty and calls
   `adapter.save` after 300ms of quiet (at most 2s) — `core/browser/storage.ts` `createPersistence`
   (`schedule`, `flush`) ([06-persistence-sync §1.1](../specs/spec/06-persistence-sync.md))
2. The HTTP adapter's mode is the sync engine when capabilities include L2 (else document mode).
   `save` hands the state to it — `core/browser/http.ts` `createHttpStorageAdapter` `load`, `save`
   ([06-persistence-sync §7](../specs/spec/06-persistence-sync.md) step 1,
   [06-persistence-sync §8](../specs/spec/06-persistence-sync.md))
3. `ingest` diffs the tree against the current view into wire records with order keys and queues
   them. A card's queued mutation that isn't in flight yet keeps its first `baseRev` and takes the
   latest record. Shadow, checkpoint and outbox are cached in IndexedDB — `core/sync/engine.ts`
   `createSyncEngine` `save`, `ingest`; `core/sync/diff.ts` `recordsOf`, `changesBetween`;
   `core/sync/outbox.ts` `enqueue` ([06-persistence-sync §7](../specs/spec/06-persistence-sync.md)
   step 2)
4. `push` sends one batch at a time (≤ `maxPushMutations`), marked `sent`, to `POST …/sync/push` —
   `core/sync/engine.ts` `push`, `batchOf`; `core/browser/syncTransport.ts` `createSyncTransport`
   ([06-persistence-sync §7](../specs/spec/06-persistence-sync.md) step 3)
5. `settle`: `applied` moves the shadow to the new rev and later mutations of that card rebase on
   it. `rejected` drops the mutation with a notice. `conflicts` sets the shadow to `current`, drops
   the local edit if `current` is gone, and otherwise runs `mergeRecord` — `core/sync/outbox.ts`
   `settle` ([06-persistence-sync §7](../specs/spec/06-persistence-sync.md) step 3)
6. `mergeRecord` merges per field over the shared `MERGE_FIELDS` (`title`, `autoTitle`, `data`,
   `capabilities`, `tile`, `binned`), plus `(parentId, orderKey)` as one `place` field. A field
   changed on both sides takes the server value, holds the local one and lists the card —
   `core/sync/merge.ts` `MERGE_FIELDS`; `core/sync/outbox.ts` `mergeRecord`
   ([06-persistence-sync §7.2](../specs/spec/06-persistence-sync.md))
7. The conflict list reaches the store as `SyncStatus` (`setSyncStatus`). The "N conflicts"
   indicator opens the dialog. "Keep mine" re-queues the held values against the server's current
   rev. "Keep theirs" and closing the dialog drop the held values — `core/sync/connection.ts`
   `withConflicts`; `shell/SyncIndicator.tsx` `SyncIndicator`; `shell/ConflictDialog.tsx`
   `ConflictDialog`; `core/sync/engine.ts` `resolveConflict`, `keepMine`
   ([06-persistence-sync §7](../specs/spec/06-persistence-sync.md))
8. Remote edit: the L3 stream (or the L2 poll) feeds records to `receive`, which skips own echoes,
   drops unsent edits of deleted cards and advances the checkpoint. `refresh` rebuilds shadow +
   outbox (`viewOf`), runs `repairTrash` and delivers the result — `core/sync/engine.ts`
   `openStream`, `onCard`, `take`, `refresh`, `deliver`; `core/sync/outbox.ts` `receive`, `viewOf`;
   `core/sync/merge.ts` `repairTrash`
   ([06-persistence-sync §7](../specs/spec/06-persistence-sync.md) steps 4, 7)
9. The persistence loop first flushes its own pending save, then dispatches `replaceWorkspace` with
   the remote tree. It keeps this tab's `ui` apart from the theme and isn't audited —
   `core/browser/storage.ts` `createPersistence` `applyExternal`; `core/workspace.ts` reducer case
   `replaceWorkspace` ([06-persistence-sync §1.1](../specs/spec/06-persistence-sync.md))
10. Document mode (L0/L1) has no outbox: `PUT …/document` with the ETag; on a 412 or a
    changed poll result, `getDocument` → `integrate` → `merge` runs `mergeTrees` over whole trees,
    using the same `MERGE_FIELDS` with `parentId` as its own field and sibling order from
    `siblingOrder`, then puts the result again — `core/sync/document.ts` `createDocumentMode`
    (`push`, `integrate`, `merge`); `core/sync/merge.ts` `mergeTrees`
    ([06-persistence-sync §7](../specs/spec/06-persistence-sync.md))

**Check:**

- The client resolves per card, per field, and `data` merges as one value: two people editing
  different parts of one note conflict.
- The default is Keep theirs: closing the dialog, or the page unloading, keeps the server value.
- Remote states replace the whole tree through `replaceWorkspace`, not through tool calls. Remote
  changes don't enter the audit log, so local Undo of a card changed remotely is refused "Changed
  since".

## 15. Layout, selection and a batch action

The user switches a container to a list, Ctrl/Cmd-clicks three rows and runs a type's batch action
from the bulk bar; Undo reverses all three in one step.

1. The container's layout picker (its Settings view) writes `data.layout` with `ctx.setData`; its
   full view mounts the layout with `ctx.mountLayout(el, { source: "children", layout })`, which
   core checks (`layoutSpecProblem`) and hands to the host — `builtins/types.ts` `containerFull`,
   `containerSettings`; `builtins/layoutSettings.ts`; `core/context.ts` `mountLayout`
   ([03-views §3](../specs/spec/03-views.md))
2. The React stage portals `CardLayout` into the element; its items, groups and columns are one
   shared model; leaf cards become rows with their thumbnail view, other cards tiles or rows —
   `components/host/CardViewHost.tsx` `MountedView`; `components/layout/CardLayout.tsx`;
   `shell-common/layouts.ts` `layoutSource`, `tableColumns`; the Web Components shell
   `elements/layout.ts` `mountLayout` ([03-views §3.1](../specs/spec/03-views.md),
   [02-card-types §2.4](../specs/spec/02-card-types.md))
3. Ctrl/Cmd-click toggles, Shift-click extends: `selectionAfter` over the layout's items in display
   order, then `ui.selection.set { cardIds }`, whose reducer case `select` keeps live siblings only;
   a focus change clears it — `shell-common/selectionController.ts` `createSelectionController`
   `press`, rendered by `components/layout/selection.ts` `useLayoutSelection`;
   `shell-common/selection.ts` `selectionAfter`; `shell-common/tools/selectionTools.ts`;
   `core/workspace.ts` cases `select`, `focus` ([03-views §3.3](../specs/spec/03-views.md),
   [01-model §3](../specs/spec/01-model.md))
4. The bulk bar lists Move to…, Duplicate, the batch actions every selected card's type declares,
   Delete and Clear, each disabled by `checkCall` with `cardIds` — `shell-common/selection.ts`
   `bulkItems`; `components/layout/CardLayout.tsx` `BulkBar`
   ([05-shell §4.10](../specs/spec/05-shell.md))
5. `card.<type>.<action>` with `cardIds`: `canCall` checks every card and runs the batch purely,
   with its new cards, on a simulated state; the handler dispatches one `runCardAction { ids }` (all
   or nothing in the reducer) and one `addChild` per new card — `core/tools/cards.ts`
   `registerAction`, `callActions`, `applies`; `core/rules.ts` `runCardAction`
   ([07-commands §6.2](../specs/spec/07-commands.md))
6. The registry records one audit entry for the call (every touched card's before and after), so
   `workspace.undo` reverses the three cards in one `applyRecords` — `core/commands.ts` `finish`;
   `core/audit.ts` `touchedBy`, `planUndo` ([07-commands §5.2, §7](../specs/spec/07-commands.md))

**Check:**

- Id-list tools (`workspace.card.move`, `.copy`, `.delete`, `.trash`, `.restore` with `cardIds`)
  plan every step on the state the steps before leave (`planSteps`), so the first refusal names its
  card and nothing changes.
- Drag of a selected card drags the selection: the drop plan takes `cardIds` (`shell-common/drop.ts`
  `selectionPlan`).

## 16. Lifecycle: a lock, an archive and a version restored

A project type closes (locks its subtree), keeps an archive of finished cards, and the user restores
an earlier title from the card's History.

1. A type's `locked(data, summary)` (private paths removed) holds for the project; with
   `lockSubtree` its descendants are locked too — `core/registry.ts` `lockOf`, `core/selectors.ts`
   `selectLockedBy` ([01-model §5](../specs/spec/01-model.md))
2. Every caller's rename, `setData`, action (but a `whileLocked` one), add, move and trash is
   refused `locked { cardId }` before dispatch, and the reducer rejects the same — `core/rules.ts`
   `lockProblem`, `editProblem`, `arrivalProblem`, `moveBlocker`, `deleteBlocker`; the card menu
   disables Rename with the reason — `shell-common/cardMenu.ts` `cardMenuEntries`
   ([01-model §5](../specs/spec/01-model.md), [07-commands §4](../specs/spec/07-commands.md))
3. Archive (card menu or bulk bar under an archive owner, or `workspace.card.archive`):
   `archiveProblem`, then the reducer moves the card to the end of the nearest `archive: true`
   ancestor's children with `binned = { bin: "archive", from, index, at }` — `core/trash.ts`
   `archiveProblem`, `core/workspace.ts` case `"archive"`, `core/tree.ts` `insertAt` (live cards
   stay before bin items) ([01-model §4](../specs/spec/01-model.md),
   [05-shell §4.7](../specs/spec/05-shell.md))
4. Bin items leave child lists, numbering, rollups, query and search (`liveChildren`); the owner's
   full view gets `ctx.bin` (`selectBinView`, no purge date) — `core/model.ts` `liveChildren`,
   `core/selectors.ts` `rollupChildren`, `core/query.ts` `collect`, `core/search.ts`,
   `core/context.ts` ([04-facts-query §1.2](../specs/spec/04-facts-query.md),
   [03-views §1](../specs/spec/03-views.md))
5. History (card menu): `workspace.card.history` reads the backend's versions (feature `history`) or
   this device's audit log — who (`by`), when, tool, fields per card; the subtree switch adds the
   cards inside — `core/tools/historyTools.ts`, `core/audit.ts` `cardHistory`,
   `shell-common/history.ts`, `shell/HistoryDialog.tsx`, `elements/sheets.ts` `openHistoryDialog`
   ([07-commands §7.3](../specs/spec/07-commands.md))
6. Restore this version: `workspace.card.history.restore` writes the entry's title, `autoTitle`,
   data and capabilities in one `applyRecords`; logged, so the toast's Undo reverts it —
   `core/audit.ts` `versionAfter`, `planRestore`, `shell-common/toasts.ts` `undoNotice`
   ([06-persistence-sync §11](../specs/spec/06-persistence-sync.md))

**Check:**

- Locks apply to operations only: load, import, sync merge and undo (`applyRecords`) are exempt.
- An archive is a bin operation, not a delete: `canDelete` does not apply and `onDelete` runs only
  on Delete permanently.

## 17. Files: an upload, a download, a purge and a query export

With a backend that advertises level L5, the user adds a file with "+", downloads it, deletes it for
good, and exports a query as CSV.

1. Plus lists `File` only while `ui.file.add` is registered (a backend's services) and its `canCall`
   passes: the type has `fromFile`, the blob store is advertised, and `workspace.card.create`
   accepts the type's data there — `shell-common/controls.ts` `offersType`, `addTool`, `addEntries`
   (`upload`); `shell-common/tools/fileTools.ts` `registerFileTools`
   ([05-shell §4.2](../specs/spec/05-shell.md), [02-card-types §4](../specs/spec/02-card-types.md))
2. Choosing it runs `ui.file.add` inside the click: the picker opens before anything is awaited; a
   file over `limits.maxBlobBytes` is refused `fileTooLarge` before it is sent (a warning toast) —
   `shell-common/files.ts` `addFromFile`, `core/browser/download.ts` `pickFile`,
   `core/browser/blobs.ts` `blobAccessFor`
   ([06-persistence-sync §10](../specs/spec/06-persistence-sync.md))
3. Upload: `POST …/blobs` with the raw bytes → `BlobInfo`; then `workspace.card.create` with
   `fromFile(blob, name)`, named after the file (`suggestTitle` gets the data) —
   `core/browser/blobs.ts` `createBlobsApi`, `core/tools/cardTools.ts` `fileTypeProblem`,
   `core/naming.ts` `suggestedTitle`, `builtins/file.ts` `fileType`
4. The leaf row shows "name · size"; Settings mounts the full view, which reads the blob through
   `ctx.blobs` for the image preview and Download, and Replace uploads and `setData`s —
   `core/context.ts` (`blobs`), `builtins/file.ts` `fileFull`
   ([03-views §1.1](../specs/spec/03-views.md))
5. Delete for good from the trash: after the commit the purge tools collect the deleted cards' blobs
   (`blobs(data)`, also those their undo entries recorded) that no card left and no other undo entry
   holds and `DELETE …/blobs/{id}` each; an undoable delete (no trash) or a Replace keeps them until
   their undo entries leave the history, which `collectHistoryOrphans` watches —
   `core/blobs.ts` `orphanedBlobs`, `orphanBlobIds`, `removeBlobs`, `core/tools/cardTools.ts`
   `workspace.card.delete`, `core/tools/trashTools.ts` `removeItems`
6. Query export: `workspace.card.query { format: "csv" }` returns `{ file }`; the registry turns it
   into a result with `file` and `structuredContent` `{ file: { name, mime, size, text } }`, and the
   shell downloads the file of a `ui` call — `core/tools/queryTool.ts` `queryCsv`, `core/csv.ts`,
   `core/toolResults.ts` `fileResult`, `shell-common/tools/fileTools.ts` `downloadFileResults`
   ([07-commands §2](../specs/spec/07-commands.md))

**Check:**

- Without L5 (or locally) the type is never offered and `workspace.card.create` refuses it
  `blobsUnavailable`; existing file cards show the file unavailable.
- Export and import carry `BlobInfo` references, not bytes.
