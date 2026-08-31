# Contributing

## Setting up

1. Node 22. `nvm use` reads `.nvmrc`.
2. `npm install`
3. `npm run dev` to run the app. `npm run verify` before every push.

`npm run verify` runs typecheck, lint, the unit tests and the security invariant tests,
in that order, and exits non-zero on the first failure. CI runs the same command on
Ubuntu and Windows through `.github/workflows/verify.yml`, so a change that passes
locally on macOS can still fail on a path separator or a shell assumption.

## Conventions

The conventions live in `AGENTS.md` and apply to code, comments, documentation, commit
messages and UI copy alike: British English, no em-dashes, a block comment at the top of
every module saying what it does and what it must never do, explicit over clever. Read it
before opening a pull request. Reviewers will refer to it rather than restate it.

## What a pull request needs

- `npm run verify` passes locally and in CI.
- Any change to `app.config.ts` is its own commit. The `reason` field is written for the
  end user, who sees it on the permissions screen, and the commit message says why the
  capability is needed. A feature commit that also widens the manifest will be asked to
  split.
- No new dependency without a justification in the pull request description. The
  template's value is in being small enough to read.
- No change to `src/main/window.ts`, `src/main/net/guarded-fetch.ts`,
  `src/main/security/csp.ts` or `tests/security-invariants.test.ts` without a reference
  to `docs/security.md` and an explanation of why the invariant should change.
  `src/preload/index.ts` changes only to add one named method per new channel.
- British English, no em-dashes, no exclamation marks in documentation, no emoji.
- Unit tests under `tests/unit/` for any pure logic.
- A `SETUP.md` in the integration directory for any new credential, covering the console
  steps a person has to perform.

## Scope

This is a template, and its ceiling is roughly 3,000 lines of non-generated source. Pull
requests adding any of the following will be declined, however well written: auto-update,
plugin or extension systems, state management libraries, ORMs or database layers, multiple
windows or tray applications, internationalisation, telemetry or analytics. Open an issue
first if you believe one of these is needed and want to make the case.

Bug fixes, security improvements, clearer documentation and smaller diffs are welcome.

## Reporting a security issue

See `SECURITY.md`. Do not open a public issue for a vulnerability.
