/**
 * src/shared/csp-nonce.ts
 *
 * A fixed nonce used only in development. Vite injects the hot-reload client and the
 * styles it serves as inline tags; tagging them with this nonce lets the Content
 * Security Policy permit exactly those tags and nothing else.
 *
 * This value must never be used in a packaged build. `src/main/security/csp.ts` only
 * includes it when the app is unpackaged, and production builds emit plain files that
 * need no nonce at all. A fixed nonce in production would be equivalent to
 * 'unsafe-inline', which is precisely what the policy exists to forbid.
 */

export const DEV_CSP_NONCE = 'electron-vite-development-only';
