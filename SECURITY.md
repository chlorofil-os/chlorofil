# Security policy

## Supported versions

ChloroFilOS is in 0.x. Security fixes land on `main` and in the next release of the
`@chlorofil-os/*` packages; older 0.x releases are not patched.

## Reporting a vulnerability

Report it privately through GitHub:
[Security → Report a vulnerability](https://github.com/chlorofil-os/chlorofil/security/advisories/new).
Do not open a public issue.

Include the affected package and version (or commit), the shell, steps to reproduce and the
impact you see. You get an acknowledgement within 7 days; a fix or a decision follows once the
report is confirmed, and the advisory is published with the fix.

## Scope

In scope: the framework in `chlorofil-os/` and its packages, the backend contract in
`contract/` and the contract fake. Out of scope: the dev-only assistant backend
(`contract/dev/`), the Docker dev setup and the e2e fixtures.
