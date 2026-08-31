/**
 * vitest.config.ts
 *
 * Test runner configuration. Tests run in plain Node, never inside Electron, so anything
 * that touches `electron` is mocked in the test file. Keep it that way: the security
 * invariant tests need to finish in well under a second to sit in the inner loop.
 */

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
