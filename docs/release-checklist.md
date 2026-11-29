# Release checklist

How a version of the `@chlorofil-os/*` packages is cut. The seven packages (`core`, `react`,
`elements`, `vue`, `svelte`, `solid`, `lit`) share one version and are released together.
Versioning is [SemVer](https://semver.org/) with the 0.x rule in [CHANGELOG.md](../CHANGELOG.md):
until 1.0 a minor bump may break the public API, a patch bump does not.

## Before the tag

- [ ] `main` is green in CI: `check`, `contract fuzz` and every `e2e` job.
- [ ] The version is the same in `chlorofil-os/package.json` and every
      `chlorofil-os/packages/<name>/package.json`, including the `@chlorofil-os/*` versions under
      `dependencies`; `package-lock.json` regenerated with `npm install`.
- [ ] `CHANGELOG.md`: the `[Unreleased]` entries moved under `## [x.y.z] - YYYY-MM-DD`, breaking
      changes named as such.
- [ ] Docs that state a version or status agree with it: `README.md` "Status",
      [getting-started.md](getting-started.md).
- [ ] `npm run check` passes locally from `chlorofil-os/` (it builds the packages, type-checks
      every public entry as a consumer and checks the size budgets).
- [ ] `npm pack --dry-run -w packages/<name>` lists `dist/`, `README.md`, `LICENSE` and
      `THIRD-PARTY-NOTICES.md` for each package and nothing else.

## Tag and publish

```sh
git tag vX.Y.Z
git push origin main vX.Y.Z
```

The `publish` job in [.github/workflows/ci.yml](../.github/workflows/ci.yml) runs on a `v*` tag
once `check`, `contract fuzz` and `e2e` passed: it builds the packages, refuses a tag that does
not match every package version, and stages them on npm, `core` first. It uses npm trusted
publishing: each package trusts the `ci.yml` workflow of this repository (package settings on
npmjs.com, "Trusted Publisher"), so no token is stored and provenance is attached automatically.

- [ ] Approve the seven staged versions on npmjs.com (Staged Packages), `core` first; each asks
      for a two-factor code. They are installable once approved.

## After the publish

- [ ] Install the packages into a clean project and mount a shell
      ([getting-started.md](getting-started.md)).
- [ ] Create the GitHub release for the tag with the changelog section as its notes.
- [ ] Open the next `[Unreleased]` section in `CHANGELOG.md`.
