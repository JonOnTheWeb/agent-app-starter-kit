/**
 * src/renderer/env.d.ts
 *
 * Pulls Vite's client types (import.meta.env and asset imports) into the renderer project.
 * It must never declare anything of its own; `window.app` is typed in src/preload/index.d.ts.
 */

/// <reference types="vite/client" />
