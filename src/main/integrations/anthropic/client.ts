/**
 * src/main/integrations/anthropic/client.ts
 *
 * The one call path to the Anthropic Messages API: send a description of the coming
 * week, receive a short list of suggestions. Runs in the main process only.
 *
 * THIS MODULE MUST NEVER
 * ----------------------
 * - Reach the network other than through `guardedFetch`, so the manifest is enforced.
 * - Put the API key, the request body, or a raw response in an error message or a log
 *   line. Error messages are shown to the user verbatim.
 * - Trust the reply. It is parsed with Zod, and a malformed reply is a normal error path
 *   rather than an exception: the model returning something odd is routine.
 * - Accept anything the renderer supplied. The caller builds the week summary itself.
 */

import type { SuggestionsResult, WeekSummary } from '../../../shared/ipc';
import { AppError } from '../../errors';
import { guardedFetch } from '../../net/guarded-fetch';
import { getSecret } from '../../secrets/store';
import { describeWeek, SYSTEM_PROMPT } from './prompt';
import {
  ErrorBodySchema,
  MessageResponseSchema,
  SUGGESTIONS_JSON_SCHEMA,
  SuggestionsReplySchema,
} from './schemas';

/** The model that produces suggestions. This is the one place to change it. */
export const MODEL = 'claude-opus-5';

/** The secret key declared in `app.config.ts` that holds the user's API key. */
export const API_KEY_SECRET = 'anthropic.apiKey';

const MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';

/** Gates the `fallbacks` request field. The header and the field are sent together. */
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/**
 * Thinking tokens count against this, so it is a ceiling rather than a spend target:
 * the model stops when it is done, and a low cap would cut the reply off mid-thought.
 */
const MAX_TOKENS = 16_000;

/** A thinking model can take a while, so this is well above the guardedFetch default. */
const TIMEOUT_MS = 120_000;

/** Parse a body as JSON without letting a non-JSON body turn into a thrown error. */
async function readJsonBody(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** Map a non-2xx status to the error the user sees. Never includes the request. */
function errorForStatus(status: number, body: unknown): AppError {
  if (status === 401) {
    return new AppError(
      'auth',
      'The Anthropic API key was rejected. Clear it on the Permissions screen; the setup wizard reappears.',
    );
  }
  if (status === 429) {
    return new AppError('upstream', 'Anthropic rate limited this request. Try again shortly.');
  }
  if (status >= 500) {
    return new AppError('upstream', 'Anthropic is having trouble at the moment. Try again shortly.');
  }
  // Every other 4xx (400, 403, 404 and so on) is explained in the body. That text is
  // Anthropic's, not ours, and it is the only thing that tells a developer what to fix.
  const parsed = ErrorBodySchema.safeParse(body);
  const detail = parsed.success ? `: ${parsed.data.error.message}` : '.';
  if (status === 404) {
    return new AppError('upstream', `Anthropic returned 404, usually a wrong model name (the app asked for "${MODEL}")${detail}`);
  }
  return new AppError('upstream', `Anthropic rejected the request (HTTP ${status})${detail}`);
}

/** Ask Claude for suggestions about the given week. */
export async function generateSuggestions(summary: WeekSummary): Promise<SuggestionsResult> {
  const apiKey = await getSecret(API_KEY_SECRET);
  if (apiKey === null) {
    throw new AppError(
      'not-configured',
      'No Anthropic API key is stored. Add one in the setup wizard.',
    );
  }

  // No `thinking`, `temperature` or `top_p`: this model thinks adaptively by default and
  // rejects sampling overrides with a 400.
  const request = {
    model: MODEL,
    max_tokens: MAX_TOKENS,
    // A safety-classifier decline is re-run server-side on a fallback model instead of
    // surfacing here as an error.
    fallbacks: 'default',
    output_config: { format: { type: 'json_schema', schema: SUGGESTIONS_JSON_SCHEMA } },
    system: SYSTEM_PROMPT,
    messages: [{ role: 'user', content: describeWeek(summary) }],
  };

  const response = await guardedFetch(MESSAGES_URL, {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': API_VERSION,
      'anthropic-beta': FALLBACK_BETA,
      'content-type': 'application/json',
    },
    body: JSON.stringify(request),
    timeoutMs: TIMEOUT_MS,
  });

  const body = await readJsonBody(response);

  if (!response.ok) {
    throw errorForStatus(response.status, body);
  }

  const parsed = MessageResponseSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError('upstream', 'Anthropic returned a response the app did not recognise.');
  }
  const message = parsed.data;

  // Check why the model stopped before reading what it wrote: a refusal or a truncated
  // reply can still carry a text block, and that text must not be mistaken for an answer.
  if (message.stop_reason === 'refusal') {
    throw new AppError('upstream', 'Claude declined to answer this request.');
  }
  if (message.stop_reason === 'max_tokens') {
    throw new AppError('upstream', 'The reply was cut off. Try again.');
  }

  const text = message.content.find((block) => block.type === 'text')?.text;
  if (text === undefined) {
    throw new AppError('upstream', 'Claude returned no text to read suggestions from.');
  }

  let reply: unknown;
  try {
    reply = JSON.parse(text) as unknown;
  } catch {
    throw new AppError('upstream', 'Claude returned a reply that was not valid JSON.');
  }

  const suggestions = SuggestionsReplySchema.safeParse(reply);
  if (!suggestions.success) {
    throw new AppError(
      'upstream',
      'Claude returned a reply that did not match the expected shape.',
    );
  }

  return { suggestions: suggestions.data.suggestions, model: message.model };
}
