# ChloroFilOS documentation

Guides and references, by reader. The behaviour itself is specified in
[specs/spec/](../specs/spec/00-overview.md), which is normative: where a guide and the spec
disagree, the spec is right.

## Using a workspace

- [User guide](user-guide.md): cards, navigation, the card menu, layouts, built-in card types,
  search, trash, export and import, keyboard.

## Building an application on the packages

- [Getting started](getting-started.md): install, mount the React shell or the Web Components
  shell (also from Vue, Svelte, Solid and Lit), styles, mount options, tile grids.
- [Card type guide](card-type-guide.md): a tutorial that builds one card type.
- [Plugin API](plugin-api.md): the reference for card types: the view contexts, reads and queries,
  layouts, placement, lifecycle, iframe app types, files.
- [Flags and defaults](flags-and-defaults.md): every flag and opt-in, and every default of a
  mount with no options.

## Backends and the assistant

- [Backend guide](backend-guide.md): the contract levels L0–L5, the smallest backend, connecting
  the shell, conformance checks. Reference: [contract/README.md](../contract/README.md).
- [Assistant guide](assistant-guide.md): turning the assistant on, the `ModelProvider` interface,
  the tools it sees, local development, optional extensions.

## Working on the framework

- [Dev reference](dev-reference.md): every npm command, dev-build URL parameters, the e2e runner,
  Compose and the `src/` module map.
- [Architecture patterns](architecture-patterns.md): the patterns the code uses, where, why, and
  where they stop.
- [Walkthrough](walkthrough.md): seventeen user flows traced from the user's action to the files
  and symbols that carry it out.
- [Release checklist](release-checklist.md): how a version is cut and published.
- [CONTRIBUTING.md](../CONTRIBUTING.md): setup, checks and code rules for contributors.
