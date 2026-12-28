import { z } from 'zod';

export const QUICK_WRITE_PATH = '/api/quick-write';

export const QUICK_WRITE_MAX_TEXT_CHARS = 20_000;
export const QUICK_WRITE_MAX_SELECTION_CHARS = 20_000;
export const QUICK_WRITE_MAX_PREVIOUS_CHARS = 20_000;
export const QUICK_WRITE_MAX_WINDOW_CHARS = 8_000;
export const QUICK_WRITE_MAX_WORDS = 60;
export const QUICK_WRITE_MAX_WORD_CHARS = 60;
const QUICK_WRITE_MAX_LANGUAGE_CHARS = 35;
const QUICK_WRITE_MAX_MODEL_CHARS = 200;

const LANGUAGE_TAG = /^(?:[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*)?$/;

export const QuickWriteTaskSchema = z.enum(['clean', 'write']);
export type QuickWriteTask = z.infer<typeof QuickWriteTaskSchema>;

export const QuickWriteAppKindSchema = z.enum([
  'mail',
  'chat',
  'document',
  'code',
  'browser',
  'other',
]);
export type QuickWriteAppKind = z.infer<typeof QuickWriteAppKindSchema>;

/** One request to POST /api/quick-write. Every field is sent; `''` and `[]` mean none. */
export const QuickWriteRequestSchema = z.object({
  task: QuickWriteTaskSchema,
  /** The raw transcript for `clean`, the spoken or typed instruction for `write`. */
  text: z
    .string()
    .min(1)
    .max(QUICK_WRITE_MAX_TEXT_CHARS)
    .refine((text) => text.trim().length > 0),
  selection: z.string().max(QUICK_WRITE_MAX_SELECTION_CHARS),
  /** The text Quick Write last inserted; read only when nothing is selected. */
  previous: z.string().max(QUICK_WRITE_MAX_PREVIOUS_CHARS),
  windowText: z.string().max(QUICK_WRITE_MAX_WINDOW_CHARS),
  mayAskForWindow: z.boolean(),
  appKind: QuickWriteAppKindSchema,
  words: z
    .array(z.string().trim().min(1).max(QUICK_WRITE_MAX_WORD_CHARS))
    .max(QUICK_WRITE_MAX_WORDS),
  /** A BCP-47 tag, or `''` when the client does not know it. */
  language: z.string().max(QUICK_WRITE_MAX_LANGUAGE_CHARS).regex(LANGUAGE_TAG),
  /** A model key from the catalog, or `''` for the default. */
  model: z.string().trim().max(QUICK_WRITE_MAX_MODEL_CHARS),
});
export type QuickWriteRequest = z.infer<typeof QuickWriteRequestSchema>;

/**
 * What the text is for: `insert` at the cursor, `replace` the selection, or
 * `answer`, which is shown to the person and never typed into the app.
 */
export const QuickWriteUseSchema = z.enum(['insert', 'replace', 'answer']);
export type QuickWriteUse = z.infer<typeof QuickWriteUseSchema>;

export const QuickWriteResponseSchema = z.discriminatedUnion('outcome', [
  z.object({
    outcome: z.literal('text'),
    use: QuickWriteUseSchema,
    text: z.string().min(1),
    model: z.string().min(1),
  }),
  z.object({ outcome: z.literal('needs-window') }),
]);
export type QuickWriteResponse = z.infer<typeof QuickWriteResponseSchema>;

/**
 * Whether `needs-window` is a possible answer: only a `write` with nothing
 * selected, no window text yet, and a client that may ask the person for it.
 */
export function quickWriteMayAskForWindow(
  request: Pick<QuickWriteRequest, 'task' | 'selection' | 'windowText' | 'mayAskForWindow'>,
): boolean {
  return (
    request.task === 'write' &&
    request.mayAskForWindow &&
    request.selection.trim() === '' &&
    request.windowText.trim() === ''
  );
}

/**
 * The words a transcription should expect, one form entry each, on
 * /api/voice/transcribe and /api/llm/v1/audio/transcriptions.
 */
export const TRANSCRIPTION_KEYWORDS_FIELD = 'keywords[]';
export const TRANSCRIPTION_MAX_KEYWORDS = 60;
export const TRANSCRIPTION_MAX_KEYWORD_CHARS = 60;
