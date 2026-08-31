# Publishing

`npm run package` produces an unsigned installer for the platform you run it on. That is
the default, and it is enough for using the app yourself, for handing a build to someone
willing to click through a warning, and for testing. Distributing to anyone else needs
code signing on both platforms, and code signing costs money and involves identity checks
that cannot be automated. This document covers what an unsigned build looks like, what
signing actually costs, and how the release workflow is switched on once you have decided
to pay. The Claude Code checklist for the same sequence is
`.claude/skills/ship-release/SKILL.md`.

## Local builds

`npm run package` runs `electron-vite build` and then `electron-builder --publish never`,
configured by `electron-builder.yml`. Output goes to `release/`: a `.dmg` and a `.zip` on
macOS, an NSIS `.exe` installer on Windows. Each platform builds only for itself. There is
no cross-compilation, so a Windows installer needs a Windows machine or the Windows runner
in the release workflow.

Unsigned builds behave like this:

- macOS: Gatekeeper reports the app is from an unidentified developer, or that it is
  damaged and should be moved to the bin. On current macOS versions the right-click and
  Open route no longer bypasses this for unnotarised apps; the user has to go to System
  Settings, Privacy and Security, and choose Open Anyway, or clear the quarantine
  attribute with `xattr -d com.apple.quarantine` on the `.app`.
- Windows: SmartScreen shows "Windows protected your PC". The user clicks More info, then
  Run anyway.

On macOS, electron-builder signs automatically if it finds a Developer ID Application
certificate in the keychain and skips signing otherwise. To force an unsigned build on a
machine that has a certificate, set `CSC_IDENTITY_AUTO_DISCOVERY=false` in the
environment; the release workflow sets this by default. On Windows, electron-builder does
not sign unless a signing configuration is present.

## What signing costs

Honest numbers, because most tutorials are not.

### macOS

- Apple Developer Program membership: 99 USD per year. This is the only way to obtain a
  Developer ID certificate, and there is no cheaper tier.
- A Developer ID Application certificate: issued through the developer account at no
  extra cost, valid for five years.
- Notarisation: Apple scans the signed build and issues a ticket that Gatekeeper checks.
  Free with membership, but mandatory: a signed but unnotarised app is treated the same
  as an unsigned one. electron-builder handles the upload when `mac.notarize` is enabled
  and the Apple credentials are present.

There is no alternative for distribution outside the App Store. A self-signed certificate
does not satisfy Gatekeeper.

### Windows

Since 1 June 2023 the CA/Browser Forum has required the private key of every code signing
certificate to be generated and stored on certified hardware: a USB token, a hardware
security module, or a cloud signing service that holds the key for you. The `.pfx` file
that most tutorials show being exported and pasted into a CI secret can no longer be
issued for a new certificate. The options in practice:

- An OV (organisation validation) certificate shipped on a USB token: roughly 200 to 400
  USD per year, plus the token. Signing requires the token to be plugged into the machine
  doing the signing, so it works on a developer's machine and not in CI.
- A cloud signing service (Azure Trusted Signing, DigiCert KeyLocker, SSL.com eSigner,
  and others): the key lives with the provider and signing is an API call authenticated
  with credentials that can be stored as CI secrets. Prices range from about 10 USD per
  month for Azure Trusted Signing, which has eligibility conditions on the organisation,
  to several hundred USD per year for the others.
- An EV certificate builds SmartScreen reputation immediately; an OV certificate builds it
  over time as people install the app. Both need hardware or cloud key storage.

A physical token cannot be plugged into a GitHub Actions runner. If releases are
automated, cloud signing is what you want.

### Both platforms together

Budget roughly 400 to 700 USD per year across both platforms, plus the time for the
identity checks (a D-U-N-S number for a company, or personal identity verification for an
individual), which take days to weeks the first time.

### Google OAuth verification

Not a signing cost, but it blocks distribution just as effectively. The Calendar scope
this app requests (`https://www.googleapis.com/auth/calendar.readonly`) is classed by
Google as sensitive. While the OAuth consent screen is in Testing status, only the
accounts listed as test users can sign in, up to 100 of them, and their refresh tokens
expire after seven days. Moving the consent screen to Production removes the seven-day
expiry but keeps the 100-user cap and shows an "unverified app" warning on sign-in until
the app passes Google's verification. Verification requires a published privacy policy
on a domain you control, a homepage describing the app, and a recorded demonstration of
the OAuth flow, and takes days to weeks. Plan for this before the first release rather
than after it.

## Placeholders to change before publishing

The template ships with placeholder identity values. Change all of them, and keep the
copies in step:

| Value | Where |
|---|---|
| `appId`, currently `com.jonathonlucas.agent-app-starter-kit` | `app.config.ts` under `app.appId`, and `electron-builder.yml` under `appId`. Reverse-DNS and unique to you. Changing it after a release makes the operating system treat the app as a new one. |
| Product name, currently `Agent App Starter Kit` | `app.config.ts` under `app.name`, `electron-builder.yml` under `productName`, and the `<title>` in `src/renderer/index.html`. |
| `name` and `version` | `package.json`. The installer file names are derived from them. |
| `repositoryUrl`, currently `https://github.com/JonOnTheWeb/agent-app-starter-kit` | `app.config.ts` under `app.repositoryUrl`, and the `externalLinks` prefix that mirrors it. The setup documents are opened from here. |
| `build/icon.png` | Replace with your own icon, 1024 by 1024 pixels. electron-builder derives the platform formats from it. |

`electron-builder.yml` duplicates `appId` and `productName` on purpose: it reads YAML only.

## Enabling signing and notarisation

### macOS

1. Export the Developer ID Application certificate and its private key from Keychain
   Access as a `.p12`, base64-encode it, and store the result as the `CSC_LINK` secret.
   Store the export password as `CSC_KEY_PASSWORD`. electron-builder imports the
   certificate into a temporary keychain at build time. Locally, having the certificate
   in your login keychain is enough and no variables are needed.
2. Create an app-specific password for your Apple ID at appleid.apple.com. Store
   `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` (the ten-character team
   identifier) as secrets.
3. In `electron-builder.yml`, change `notarize: false` under `mac` to `notarize: true`.
   electron-builder reads the three Apple variables from the environment and submits the
   signed build to the notary service.
4. `build/entitlements.mac.plist` is already in place with the hardened-runtime
   entitlements Electron needs, and `hardenedRuntime: true` is set.

### Windows

1. Choose a cloud signing provider and obtain a certificate through it.
2. For Azure Trusted Signing, electron-builder 26 has built-in support: add a
   `win.azureSignOptions` section to `electron-builder.yml` (endpoint, code signing
   account name, certificate profile name and publisher name, all from the Azure portal)
   and provide `AZURE_TENANT_ID`, `AZURE_CLIENT_ID` and `AZURE_CLIENT_SECRET` as secrets.
3. For other providers, point `win.signtoolOptions.sign` in `electron-builder.yml` at a
   small script that calls the provider's signing tool, and store that provider's
   credentials as secrets under whatever names it documents.

Never commit a certificate, a `.p12`, a `.pfx` or a signing password. `.gitignore`
excludes those file types and `tests/security-invariants.test.ts` fails if one is
tracked. The secrets store of your CI provider is where they belong.

## The release workflow

`.github/workflows/release.yml` builds and packages on a macOS runner and a Windows runner
and uploads the installers as workflow artefacts. It is disabled by default in two senses:
its only trigger is `workflow_dispatch` (a manual run from the Actions tab, given the
version to build), and every signing variable is a commented line. It never publishes.
There is no step that creates a GitHub release or uploads to a store; a person downloads
the artefacts, tests them, and publishes by hand.

Enabling signing in it:

1. Add the secrets listed above to the repository (Settings, then Secrets and variables,
   then Actions).
2. In `release.yml`, uncomment the `CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`,
   `APPLE_APP_SPECIFIC_PASSWORD` and `APPLE_TEAM_ID` lines, and check the secret names
   match what you created. Windows signing is configured in `electron-builder.yml` rather
   than in the workflow, as described above.
3. Make the `electron-builder.yml` changes described above.
4. Bump `version` in `package.json` and commit. Run the workflow from the Actions tab
   with that version; it fails early if the two do not match.
5. Download the artefacts, install each on a clean machine, and confirm Gatekeeper and
   SmartScreen open the app without warnings. Then tag the commit (`v1.2.3`) and create
   the GitHub release by hand, attaching the installers.

The workflow also contains a commented `push: tags` trigger for building automatically on
a version tag. Leave it commented until signing is configured: an unsigned build attached
to a tag looks like a release and behaves like an unsigned download.
