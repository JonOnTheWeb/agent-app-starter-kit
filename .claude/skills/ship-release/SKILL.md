---
name: ship-release
description: Version, package, sign, tag and publish a release, with the signing checklist that docs/publishing.md explains.
---

# Ship a release

Use this when the user asks for a build to distribute, a version bump, a tag or a GitHub
release. The costs and blockers (Apple Developer Program, Windows hardware key, Google
OAuth verification) are in `docs/publishing.md`; read it once. This file is the checklist.

## 1. Before the first release ever

One-off changes. Ask the user for the values; do not invent them.

1. Change `appId` from `com.jonathonlucas.agent-app-starter-kit` in both `app.config.ts`
   (`app.appId`) and `electron-builder.yml` (`appId`). Reverse-DNS, unique to the user.
   It cannot change later without the operating system treating the app as new.
2. Change the product name from `Agent App Starter Kit` in `app.config.ts` (`app.name`),
   `electron-builder.yml` (`productName`) and the `<title>` in `src/renderer/index.html`,
   and `name` in `package.json`.
3. Change `app.repositoryUrl` in `app.config.ts` (the setup documents open from it) from
   `https://github.com/JonOnTheWeb/agent-app-starter-kit` to the user's repository, and the
   `externalLinks` prefix that mirrors it with a trailing slash.
4. Replace `build/icon.png` with the user's icon, 1024 by 1024 pixels.
5. Confirm the Google OAuth consent screen status with the user. In Testing status,
   refresh tokens expire after seven days and only listed test users can sign in.

## 2. Every release

1. Bump `version` in `package.json` (semantic versioning). `package-lock.json` follows
   when you run `npm install`.
2. `npm run verify`. Green, with no skipped tests.
3. `npm run package` on each platform you are shipping for. There is no cross-compilation:
   macOS builds on macOS, Windows on Windows. Output goes to `release/`.
4. Smoke test each installer on a clean machine or account: install, launch, complete the
   setup wizard, the dashboard loads real data, quit and relaunch, the data is still there.
5. Check the installer is the size you expect. Sudden growth means something was bundled
   that should not have been; check `files` in `electron-builder.yml`.

## 3. Signing checklist

Unsigned is the default and is fine for the user's own machines. For anyone else, work
through `docs/publishing.md`:

1. macOS: a Developer ID Application certificate in the keychain (local) or `CSC_LINK`
   and `CSC_KEY_PASSWORD` (CI); `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and
   `APPLE_TEAM_ID` for notarisation; `notarize: true` under `mac` in
   `electron-builder.yml`.
2. Windows: a cloud signing provider configured in `electron-builder.yml`
   (`win.azureSignOptions` for Azure Trusted Signing, `win.signtoolOptions.sign` for
   others) with the provider's credentials as CI secrets. A `.pfx` file cannot be used
   for a certificate issued after 1 June 2023.
3. Never commit a certificate or a password. `npm run verify` fails if a `.p12`, `.pfx`,
   `.pem` or `.key` file is tracked.
4. After signing, confirm it: on macOS, `spctl --assess --type execute --verbose` on the
   `.app` reports accepted with a notarised source; on Windows, the installer's
   Properties show a Digital Signatures tab and SmartScreen does not warn.

## 4. Tag and publish

1. Commit the version bump on its own, for example `chore: release v1.2.3`.
2. Tag it `v1.2.3` and push the tag.
3. Create a GitHub release for the tag by hand, with notes listing user-visible changes,
   and attach the installers from `release/` or from the workflow artefacts.

## 5. The release workflow

`.github/workflows/release.yml` builds on macOS and Windows runners and uploads the
installers as workflow artefacts. Its only trigger is `workflow_dispatch`, every signing
variable is a commented line, and it never publishes. To use it:

1. Add the secrets from section 3 in the repository settings.
2. Uncomment the signing lines in `release.yml` and check the secret names match.
3. Run the workflow from the Actions tab with the version from `package.json`; it fails
   early if the two differ.
4. Download the artefacts, smoke test as in section 2, then tag and publish as in section 4.

Do not commit signing credentials into the workflow file, and leave the commented
`push: tags` trigger alone until signing is configured: an unsigned build attached to a
tag looks like a release and behaves like an unsigned download.
