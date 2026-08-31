# Google Calendar setup

The app reads your primary Google Calendar through Google's API. Google requires every
application that does this to be registered in a Google Cloud project you own, and the
registration cannot be automated. The steps below take about ten minutes and are done
once. Nothing here costs money.

You will end up with two values to paste into the app's setup wizard: an OAuth client ID
and an OAuth client secret.

## Steps

1. Open the Google Cloud console at https://console.cloud.google.com/ and sign in with
   the Google account whose calendar you want to use.

2. Create a project. Use the project picker at the top of the page, choose "New project",
   give it any name (for example the name of this app), and select it once it exists.

3. Enable the Google Calendar API. Go to "APIs and Services", then "Library", search for
   "Google Calendar API", open it, and press "Enable".

4. Configure the OAuth consent screen. Go to "APIs and Services", then "OAuth consent
   screen" (Google now labels this area "Google Auth Platform" in some accounts).
   - Choose the "External" user type. "Internal" is only available to Google Workspace
     organisations.
   - Fill in the app name and the support and developer contact email addresses. Leave
     everything else at its default.
   - Under "Audience" or "Test users", add the email address of every Google account that
     will use this app, including your own.
   - Leave the publishing status as "Testing".

   Two limits apply while the consent screen is in Testing: at most 100 test users, and
   each test user's sign-in expires after seven days. Moving the consent screen to
   Production lifts the seven-day expiry. Verification is a separate step, needed only to
   go beyond 100 users and to remove the unverified-app warning, and it requires a
   published privacy policy and a review by Google. For a personal tool none of that is
   needed. See `docs/publishing.md` if you intend to distribute the app.

5. Create the OAuth client. Go to "APIs and Services", then "Credentials", press "Create
   credentials", and choose "OAuth client ID".
   - Application type: "Desktop app". This is the type that allows the loopback redirect
     the app uses. Do not choose "Web application".
   - Name: anything.
   - Press "Create". A dialog shows the client ID and client secret. The client ID looks
     like `1234567890-abc.apps.googleusercontent.com` (this is an example, not a real ID).

6. Copy the client ID and client secret into the app. Run `npm run dev`, and the setup
   wizard asks for both. Paste each value and save it. They are encrypted with your
   operating system's keychain and never leave your machine except in requests to Google.

7. Connect the calendar. The wizard's last step (and the dashboard, later) offers
   "Connect Google Calendar"; press it. Your browser
   opens Google's sign-in page. Because the app is unverified, Google shows a warning
   page; press "Continue" (it may be behind an "Advanced" link). Grant read-only access.
   The browser then shows a page saying the sign-in is complete, and the app fetches your
   week.

## About the client secret

A client secret issued to a desktop application is not confidential, and Google's own
documentation says so. It is embedded in every copy of the app and can be extracted from
the installer. What protects your sign-in is PKCE: a one-off code that exists only in
memory in the app's main process for the duration of the sign-in. The secret is stored
alongside the client ID for convenience, and the app treats it as identification rather
than as a password. Do not build anything that assumes otherwise.

## Troubleshooting

**"Access blocked: this app has not been verified" with no way to continue.**
The Google account you signed in with is not on the test-user list. Add it in step 4 and
try again. If the consent screen was published rather than left in Testing, set it back
to Testing.

**"Google sign-in has expired. Connect your calendar again."**
Google returned `invalid_grant`, which means the stored refresh token is no longer valid.
The usual causes: the seven-day expiry for apps in Testing, the client ID or secret was
changed or regenerated in the console, or you removed the app under your Google account's
third-party access settings. Press "Connect Google Calendar" again.

**The browser opened but nothing happened, or the app reports the sign-in timed out.**
The app waits five minutes for Google to redirect back to it on `127.0.0.1`. Check that
you completed every step in the browser, including the unverified-app warning. If you
completed them and the app still did not notice, a firewall or security tool may be
blocking loopback connections; allow the app and try again. The sign-in is also cancelled
if the app closes while the browser tab is open.

**"The Google OAuth client ID or client secret is missing."**
One of the two values is absent. Clear the other on the Permissions screen; the setup
wizard reappears and asks for both. Paste each value with no surrounding spaces.
