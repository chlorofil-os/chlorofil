# Contributing to ChloroFilOS

Bug reports, ideas and pull requests are welcome. By taking part you agree to the
[Code of Conduct](CODE_OF_CONDUCT.md). Security issues go through [SECURITY.md](SECURITY.md),
not public issues.

## Before you start

- **Bugs:** open an issue with the bug report form: steps, expected and actual result, browser,
  shell (`react`, `wc`, `vue`, `svelte`, `solid`, `lit`).
- **Features and larger changes:** open an issue first. Behaviour is spec-driven: a change that
  alters behaviour updates [specs/spec/](specs/spec/00-overview.md) and, when it settles a
  question, adds a decision to [specs/plan/decisions.md](specs/plan/decisions.md).
- **Scope:** this repo is the card framework. Domain features (tasks, projects, due dates,
  assignees…) belong to applications built on it; they are listed in
  [specs/app-requirements.md](specs/app-requirements.md). A framework item is
  generic over all card types and domains, or is a contract, provision or API.

## Setup

Node 24.18+. All `npm` commands run from `chlorofil-os/`.

```sh
cd chlorofil-os
npm install
npm run dev                     # http://localhost:9000
npx playwright install chromium # once, for the browser suites
```

Docker works too: see [README.md](README.md#quick-start). The full command list, dev-build URL
parameters and the module map are in [docs/dev-reference.md](docs/dev-reference.md).

## Making a change

- `npm run check` must pass: lint, Prettier, `tsc -b`, build, unit tests, comment audit, package
  builds, size budgets and the contract check. `npm run format` fixes formatting.
- Pure `src/core` changes get unit tests in `test/unit/core/` (Vitest).
- UI and shell changes run the relevant browser suite:
  `npm run test:e2e -- <suite>` (`ONLY=<check ids>` picks checks). CI runs the full set.
- A bug fix comes with a check that fails without the fix.
- Change a check's assertion only when the spec or a decision changed what it asserts, and name
  that spec section or decision in the commit.

## Code rules

- **Layers:** `core/` → `lib/` → `shell-common/` → `builtins/` → `bindings/`, `adapters/` →
  `components/`, `shell/`, `elements/`; each imports only from the layers below it (ESLint
  enforces it, [09-architecture](specs/spec/09-architecture.md)).
- **State:** every state change is a command-registry tool call; the reducer is the only state
  transition ([07-commands](specs/spec/07-commands.md)).
- **Styling:** Tailwind utility classes with the `chlorofil` preset; no hand-rolled CSS.
- **Comments:** only block comments attached to a definition (file header, function, component,
  class, type, exported constant). No narrative comments inside bodies, no trailing line comments.
  The comment audit in `npm run check` enforces it.
- **Dependencies:** runtime is `react`, `react-dom` and `lucide-react` only. Propose a new
  dependency in an issue first.
- Cite specs in code comments as `spec 03-views §1.4` and decisions as `decision N`.

## Pull requests

- One topic per pull request; rebase on `main` (history stays linear, no merge commits).
- Commit subjects: `area: what changed` in the imperative, e.g.
  `e2e: warm-up opens every shell host before suites start`.
- Fill in the pull request template; CI must be green.

## License

Contributions are licensed under the [MIT License](LICENSE), the project's license.
