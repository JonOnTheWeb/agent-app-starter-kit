/**
 * src/main/integrations/anthropic/schemas.ts
 *
 * Every shape that crosses the network edge with the Anthropic Messages API: the JSON
 * schema the model is told to produce, the Zod schema that checks it actually did, and
 * the Zod schemas for the HTTP response bodies.
 *
 * This module must never trust a reply. A model's output is untrusted input like any
 * other, so it is parsed with Zod and a mismatch is a normal error rather than a crash.
 */

import { z } from 'zod';

import { SuggestionSchema } from '../../../shared/ipc';

/**
 * Sent to the API as `output_config.format.schema`, so the model is constrained to this
 * shape. Written out by hand rather than derived from the Zod schema below so that the
 * wire format is visible in the file. `SuggestionsReplySchema` must accept everything
 * this permits; `tests/unit/anthropic-client.test.ts` checks the two agree.
 */
export const SUGGESTIONS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    suggestions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          detail: { type: 'string' },
        },
        required: ['title', 'detail'],
        additionalProperties: false,
      },
    },
  },
  required: ['suggestions'],
  additionalProperties: false,
} as const;

/**
 * The parsed reply. Deliberately stricter than the JSON schema: the API guarantees the
 * shape, not the content, so empty strings and empty lists are rejected here. Reuses
 * `SuggestionSchema` so the limits match what the renderer is promised.
 */
export const SuggestionsReplySchema = z.object({
  suggestions: z.array(SuggestionSchema).min(1).max(10),
});
export type SuggestionsReply = z.infer<typeof SuggestionsReplySchema>;

/** The body of a non-2xx response. Only `error.message` is ever shown to the user. */
export const ErrorBodySchema = z.object({
  type: z.literal('error'),
  error: z.object({
    type: z.string(),
    message: z.string(),
  }),
});

/**
 * One block of a successful response. `text` is present on text blocks only; thinking
 * and fallback blocks are accepted and ignored. Unknown fields are stripped by Zod.
 */
const ContentBlockSchema = z.object({
  type: z.string(),
  text: z.string().optional(),
});

/** The parts of a successful response the client reads. Everything else is ignored. */
export const MessageResponseSchema = z.object({
  id: z.string(),
  model: z.string(),
  stop_reason: z.string().nullable(),
  content: z.array(ContentBlockSchema),
});
export type MessageResponse = z.infer<typeof MessageResponseSchema>;
