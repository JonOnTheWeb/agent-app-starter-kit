# Agent App Starter Kit

A starting point for building your own small desktop application for Windows or macOS,
with the help of an AI coding tool such as Claude Code. You do not need to be a software
engineer to use it, but you do need to be comfortable installing a program, opening a
terminal, and pasting a few commands.

It ships as a complete, working application so that nothing is theoretical: you can run
it on day one, see how it behaves, and then ask an AI to change it into the application
you actually want. The security, packaging, settings and testing work that most projects
never get round to is already done and stays in place while the AI builds on top.

## What is in the box

**A working application.** The example that ships connects to your Google Calendar, shows
statistics about the week ahead (events, booked hours, your largest free block,
meeting-free days) and asks Claude for suggestions to improve the week. It has a first-run
setup wizard that asks for the credentials it needs, a Permissions screen that lists
exactly what the app may reach, light and dark mode following your system, and a command
that produces an installer.

**The invisible parts, done properly.** Credentials are stored in the operating system's
keychain, never in a file. The app can only talk to the internet hosts, store the secrets,
write the folders and open the links that are listed in one small file, `app.config.ts`,
and that file is shown to you on the Permissions screen. A set of tests fails if anyone,
human or AI, weakens those rules.

**Instructions written for an AI.** `AGENTS.md`, `CLAUDE.md`, the procedures under
`.claude/skills/` and the reasoning under `docs/` tell an AI coding tool how this project
works, what it must never do, and how to add a screen, add a service, remove the example
integrations, or ship a release. Because the example application uses every pattern the
kit provides, an AI building something else has working code to copy rather than prose to
interpret.

## Three ways to use it

1. **Run the example as it is.** Follow the steps below. You will need a Google account
   and an Anthropic API key; the two `SETUP.md` files walk through creating them, and the
   in-app wizard links to those files. Claude usage is billed to your own Anthropic account.
2. **Ask an AI to change or extend it.** For example: "Add a screen that lists tomorrow's
   events with a note field", or "Also connect my Outlook calendar". The AI reads the
   project's own instructions and follows the existing patterns.
3. **Ask an AI to build something new on it.** Write a short brief from
   `docs/BRIEF_TEMPLATE.md` (what the app is for, what it connects to, what it shows) and
   hand it over. The AI builds your feature first by copying the example integration, then
   removes the Google Calendar and Claude parts by following
   `docs/removing-an-integration.md`. You keep the shell, the wizard, the Permissions
   screen, the security rules and the packaging.

A prompt of this shape is what the kit is designed for: "Using the repository at
https://github.com/JonOnTheWeb/agent-app-starter-kit as a base, build me an application
that connects to my Google Calendar, shows statistics on my weeks ahead, and uses Claude to
suggest ways to improve my week." That is the application it ships with, so you can see
the result before asking for your own.

## Before you start

- A Mac or a Windows PC.
- Node.js 22, from https://nodejs.org/. This is the only tool the kit needs.
- Optionally, an AI coding tool. Claude Code reads `CLAUDE.md` automatically; other tools
  read `AGENTS.md`.
- Only if you want to run the example: a Google account for the calendar, and an Anthropic
  account for the API key. Both take about fifteen minutes to set up the first time.

## Get it running

Open a terminal (Terminal on macOS, PowerShell on Windows) and run the commands one at a
time. Each line is one command.

1. `git clone https://github.com/JonOnTheWeb/agent-app-starter-kit.git && cd agent-app-starter-kit`
2. `nvm use` if you use nvm (it reads `.nvmrc` and selects Node 22); otherwise make sure
   `node --version` prints 22 or later.
3. `npm install`
4. `npm run dev`
5. The app opens on its setup wizard. Paste your Anthropic API key. To create one, follow
   `src/main/integrations/anthropic/SETUP.md`.
6. Paste your Google OAuth client ID and client secret. To create them, follow
   `src/main/integrations/google-calendar/SETUP.md`.
7. The wizard's last step, Connect your Google Calendar, opens your browser (the dashboard
   offers the same later). Sign in with Google, then return to the app. Your week ahead
   appears, with suggestions from Claude beneath it.
8. `npm run verify` checks the whole project; it is what an AI runs after every change.
9. `npm run package` writes an installer for this computer's platform into `release/`.

## Using it with an AI agent

Point the agent at the repository URL, or at a clone of it. Claude Code reads `CLAUDE.md`,
which imports `AGENTS.md`, and then the relevant procedure under `.claude/skills/`. Other
agents read `AGENTS.md` directly. For anything larger than a small change, write a brief
first: copy `docs/BRIEF_TEMPLATE.md`, fill in the purpose, the journey and the numbered
requirements, and hand the agent that. A brief is what makes a whole application come out
in the right order.

The manifest, the security tests and the hook hold regardless of what the agent is asked
to do. If a feature needs a new host or credential, the agent adds it to `app.config.ts`
in its own commit with a reason you will see on the app's Permissions screen. Before
publishing your own application, change the identifiers: `appId`, `name` and
`repositoryUrl` under `app` in `app.config.ts` (the setup documents open from it; an
`externalLinks` prefix mirrors it), and `appId` and `productName` in
`electron-builder.yml`. `docs/publishing.md` has the list.

## Layout

```
app.config.ts              Capability manifest. Everything the app may do at runtime.
src/main/                  Privileged process: secrets, network, filesystem, OAuth.
  window.ts                Window creation with fixed security settings.
  net/guarded-fetch.ts     The only outbound HTTP path. Enforces the manifest.
  secrets/store.ts         safeStorage wrapper.
  security/                Content Security Policy and the external link guard.
  storage/                 Declared writable paths and a JSON cache.
  ipc/                     Zod-validated handlers, one file per domain.
  integrations/            google-calendar/ and anthropic/, each with a SETUP.md.
src/preload/               The window.app bridge. Named methods only.
src/shared/                Channel names, IPC types and schemas, the result type.
src/renderer/              React UI. Untrusted. Screens, shell, vendored ui components.
tests/                     Security invariants and unit tests.
docs/                      Security model, adding and removing integrations, publishing.
.claude/                   Skills, the PreToolUse hook, and its settings.
```

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Run the app with hot reload |
| `npm run verify` | Typecheck, lint, unit tests, security tests. Exits non-zero on any failure |
| `npm run test` | Unit tests only |
| `npm run test:security` | Security invariant tests only |
| `npm run typecheck` | TypeScript, main and renderer projects |
| `npm run lint` | ESLint |
| `npm run package` | Build an unsigned installer for the host platform into `release/` |

## Troubleshooting

- `npm run dev` fails with "Error: Electron uninstall". electron-vite prints this when the
  Electron binary was not downloaded during `npm install`. Run
  `node node_modules/electron/install.js` and try again.
- macOS asks for keychain access when you save a credential or when the app starts. Secrets
  are encrypted with the keychain through Electron's `safeStorage`; choose Always Allow.
- Google shows "This app is not verified" when you sign in. Expected while the consent
  screen is in Testing; press Advanced, then Continue.
- Google shows "Access blocked". Your account is not a listed test user. Add it, as
  `src/main/integrations/google-calendar/SETUP.md` describes.
- A request fails with a message naming `app.config.ts`. The host, path or link is not
  declared in the manifest. That is the boundary working as intended; see `docs/security.md`.

## Documentation

- `docs/security.md`: the threat model and the invariants, and why each exists.
- `docs/adding-an-integration.md`: the pattern for connecting a new service.
- `docs/removing-an-integration.md`: taking the example integrations out.
- `docs/publishing.md`: unsigned builds, what signing costs, and the release workflow.
- `docs/BRIEF_TEMPLATE.md`: the brief an agent fills in before building.
- `CONTRIBUTING.md` and `SECURITY.md`.

## Licence

MIT. See `LICENSE`.
