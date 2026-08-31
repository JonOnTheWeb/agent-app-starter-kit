# Security policy

## Supported versions

The `main` branch. There are no maintained release branches: fixes land on `main` and a
new version is tagged from it.

## Reporting a vulnerability

Report privately, not through a public issue or pull request:

- GitHub private vulnerability reporting on this repository (the Security tab, then
  Report a vulnerability), or
- email to me@jonathonlucas.com.

Include the commit or version, the platform, steps to reproduce, and what an attacker
gains. A proof of concept against your own installation is helpful. Please do not test
against anyone else's.

## What is in scope

Anything that breaks an invariant described in `docs/security.md`:

- The renderer reaching Node, Electron, the filesystem or the network directly.
- A weakening of the window settings in `src/main/window.ts`, the Content Security Policy
  in `src/main/security/csp.ts`, or the preload surface in `src/preload/index.ts`.
- An outbound request, a file write or an external link that bypasses the capability
  manifest in `app.config.ts`, including through a redirect.
- An IPC handler that runs on unvalidated input or accepts a request from somewhere other
  than the app's own window.
- A credential reaching the renderer, a log line, an error message, a plain file or the
  repository.
- A gap in `tests/security-invariants.test.ts` that lets one of the above through.

Findings in the template's dependencies belong with those projects. A note here is
welcome if the template's use of a dependency is the problem.

## What to expect

This is a personal open-source project. Reports are acknowledged within a week. Fixes
are made as time allows, with credit in the release notes if you want it. There is no
bug bounty.
