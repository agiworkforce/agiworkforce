import 'server-only';

import { COUNCIL_LIMITS, type CouncilConfig } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { applySecretHandlingToTexts } from '@/app/api/llm/v1/chat/completions/lib/secret-handling-gate';
import { createError } from '@/lib/errors';
import { moderateManagedPrompt } from '@/lib/moderation';
import { enforceManagedContentSafetyPreference } from '@/lib/services/managed-content-safety-service';

/**
 * The one check on what reaches a council. Whatever the person writes, wherever
 * they write it, is held to the same policy, and every text that is sent on goes
 * through the secret handling of their workspace.
 */

const SECRET_REFUSED =
  'This was not sent because it appears to contain a secret, such as an API key or access token. Remove it and try again.';

async function withoutSecrets(userId: string, texts: readonly string[]): Promise<string[]> {
  const secrets = await applySecretHandlingToTexts(userId, [...texts]);
  if (secrets.action === 'blocked') throw createError.badRequest(SECRET_REFUSED).asUserSafe();
  return texts.map((text, index) => secrets.texts[index] ?? text);
}

export async function screenCouncilTexts(
  db: DatabaseAdapter,
  userId: string,
  input: {
    /** What the person wrote for this council. */
    written: readonly string[];
    /** What they sent with it, which is judged with it: a page they attached. */
    attached?: readonly string[];
    /** What was in the chat already, and was judged when it came there. */
    known?: readonly string[];
  },
): Promise<{ written: string[]; attached: string[]; known: string[] }> {
  const { written, attached = [], known = [] } = input;
  const sent = [...written, ...attached].filter((text) => text !== '');
  const moderation = moderateManagedPrompt({ userId, segments: sent });
  if (!moderation.allowed) throw createError.badRequest(moderation.refusal).asUserSafe();
  const safety = await enforceManagedContentSafetyPreference(db, {
    userId,
    prompt: sent.join('\n\n'),
  });
  if (!safety.allowed) throw createError.badRequest(safety.refusal).asUserSafe();
  const texts = await withoutSecrets(userId, [...written, ...attached, ...known]);
  const judged = written.length + attached.length;
  return {
    written: texts.slice(0, written.length),
    attached: texts.slice(written.length, judged),
    known: texts.slice(judged),
  };
}

/** What a person wrote into a configuration: the names and the instructions of its seats. */
export function writtenInConfig(config: CouncilConfig): string[] {
  return config.seats.flatMap((seat) => [seat.name ?? '', seat.instructions ?? '']);
}

/** The configuration with its written texts replaced by what the check left of them. */
export function withWritten(config: CouncilConfig, texts: readonly string[]): CouncilConfig {
  return {
    ...config,
    seats: config.seats.map((seat, index) => {
      const name = texts[index * 2]?.slice(0, COUNCIL_LIMITS.maxSeatNameChars).trim();
      const instructions = texts[index * 2 + 1]?.slice(0, COUNCIL_LIMITS.maxSeatInstructionsChars);
      return {
        ...seat,
        ...(seat.name && name ? { name } : {}),
        ...(seat.instructions !== undefined ? { instructions: instructions ?? '' } : {}),
      };
    }),
  };
}

/** A configuration as it may be kept: a secret in it would reach every council started from it. */
export async function screenCouncilConfig(
  userId: string,
  config: CouncilConfig,
): Promise<CouncilConfig> {
  return withWritten(config, await withoutSecrets(userId, writtenInConfig(config)));
}
