import 'server-only';

import { createHash, timingSafeEqual } from 'node:crypto';

import type { NextRequest, NextResponse } from 'next/server';
import type { z } from 'zod';

import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { PayloadCeilingExceededError } from '@/lib/payload-ceiling';
import { withRateLimit } from '@/lib/rate-limit';

/**
 * Who may speak for an engineering runner. There is one credential, held by the machine
 * that runs it and never by a model on it. Every refusal is the same "not found", so the
 * address does not confirm that the engine exists, and an unset or short token admits
 * nobody.
 */

const TOKEN_MIN = 32;
const BEARER = 'Bearer ';

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function runnerToken(): string | null {
  const token = process.env['IMPROVEMENT_RUNNER_TOKEN']?.trim() ?? '';
  if (token.length >= TOKEN_MIN) return token;
  if (token) {
    logger.error(
      { length: token.length, minimum: TOKEN_MIN },
      'IMPROVEMENT_RUNNER_TOKEN is too short, so no runner is admitted',
    );
  }
  return null;
}

export function assertRunner(request: Pick<Request, 'headers'>): void {
  const expected = runnerToken();
  const header = request.headers.get('authorization') ?? '';
  const given = header.startsWith(BEARER) ? header.slice(BEARER.length).trim() : '';
  // Digests have one length, so the comparison says nothing about the length of the token.
  const matches = timingSafeEqual(digest(given), digest(expected ?? ''));
  if (!expected || !given || !matches) throw createError.notFound('Not found');
}

/** Most bodies are small; a result carries its changed files, and the other two many records. */
export const RUNNER_BODY_MAX_BYTES = 64 * 1024;
export const RUNNER_RESULT_MAX_BYTES = 512 * 1024;
export const RUNNER_OBSERVATIONS_MAX_BYTES = 2 * 1024 * 1024;
export const RUNNER_HISTORY_MAX_BYTES = 2 * 1024 * 1024;

export async function readRunnerBody<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
  maxBytes: number = RUNNER_BODY_MAX_BYTES,
): Promise<z.output<Schema>> {
  if (Number(request.headers.get('content-length') ?? 0) > maxBytes) {
    throw new PayloadCeilingExceededError(maxBytes);
  }
  const text = await request.text();
  if (Buffer.byteLength(text, 'utf8') > maxBytes) throw new PayloadCeilingExceededError(maxBytes);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw createError.validation('The body is not JSON');
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw createError.validation('The body is not valid', parsed.error.issues);
  return parsed.data;
}

/** One runner's own allowance: by its name, or by the task or deployment only it holds. */
export function limitRunner(request: NextRequest, holder: string): Promise<NextResponse | null> {
  return withRateLimit(request, 'improvement-runner', holder);
}
