# Anthropic API setup

The app asks Claude for suggestions about your week. It needs an API key from your own
Anthropic account. Nothing in this repository can create one for you.

## 1. Create an API key

1. Sign in at https://console.anthropic.com/ (create an account if you do not have one).
2. Open **API Keys** from the left-hand menu.
3. Choose **Create Key**, give it a name such as `agent-app-starter-kit`, and confirm.
4. Copy the key. It starts with `sk-ant-` and is shown once only. If you lose it, create
   a new one and delete the old one.

## 2. Billing

Requests are billed to your own Anthropic account at the published rates for the model in
use. See https://www.anthropic.com/pricing for current prices. The app makes one request
each time you ask for suggestions, so day-to-day use costs pennies, but the key is yours
and so is the bill.

## 3. Paste the key into the app

Run `npm run dev`. The setup wizard asks for the Anthropic API key. Paste it in.

The key is encrypted with the operating system keychain (Keychain on macOS, DPAPI on
Windows) and written to the app's own data directory. It is never stored in a file you
could commit, never sent anywhere except `api.anthropic.com`, and never shown to the
user interface again. To replace or remove it, clear it on the Permissions screen; the
setup wizard reappears.

## Changing the model

The model is the `MODEL` constant at the top of `src/main/integrations/anthropic/client.ts`.
That is the only place it is set. Current model names are listed in the Anthropic
documentation at https://platform.claude.com/docs/en/about-claude/models/overview.

## Troubleshooting

- **The API key was rejected (401).** The key is wrong, was pasted with extra characters,
  or has been revoked in the console. Clear it on the Permissions screen; the setup wizard
  reappears and asks for a new one.
- **Anthropic rejected the request (403).** The key works but its organisation cannot use
  the model or feature named in the message, or has no remaining credit. Check the console
  for access and billing.
- **Anthropic returned 404.** Almost always a model name the API does not know. Check
  `MODEL` against the current list in the documentation.
- **Rate limited (429).** You are sending requests faster than your account allows. Wait
  a moment and try again.
