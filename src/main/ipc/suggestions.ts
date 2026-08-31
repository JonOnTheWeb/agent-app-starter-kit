/**
 * src/main/ipc/suggestions.ts
 *
 * Handler for `suggestions:generate`. The main process fetches the week summary itself
 * and hands it to Claude. The renderer sends nothing beyond the request.
 *
 * This module must never accept data from the renderer for the prompt. A renderer that
 * could choose what the model sees could also choose what the model is told to do, and
 * the renderer is untrusted.
 */

import { CHANNELS } from '../../shared/channels';
import { EmptyInputSchema } from '../../shared/ipc';
import { generateSuggestions } from '../integrations/anthropic/client';
import { getWeekSummary } from '../integrations/google-calendar';
import { handle } from './handle';

export function registerSuggestionHandlers(): void {
  handle(CHANNELS.suggestionsGenerate, EmptyInputSchema, async () => {
    // The cached week is fine here: suggestions are about the shape of the week, and a
    // forced refresh would make every click cost a Google request as well.
    const summary = await getWeekSummary({});
    return generateSuggestions(summary);
  });
}
