/**
 * src/main/errors.ts
 *
 * The one error class the main process throws for expected failures. The `code` maps
 * directly onto the discriminated result the renderer receives, so a handler can throw
 * this from anywhere and `src/main/ipc/handle.ts` turns it into a well-typed failure.
 *
 * Messages are shown to the user. They must never include a token, a key, a request
 * body, or a URL with a query string.
 */

import type { IpcErrorCode } from '../shared/result';

export class AppError extends Error {
  readonly code: IpcErrorCode;

  constructor(code: IpcErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}
