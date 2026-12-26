import 'server-only';

import { NextResponse } from 'next/server';
import { z } from 'zod';

import { createError } from '@/lib/errors';
import { DeploymentNotFoundError, RunnerNotSeenError } from '@/lib/improvement/delivery';
import { ImprovementTaskNotFoundError } from '@/lib/improvement/tasks';

/** What a runner sends and gets is never kept by anything between it and this server. */
export function runnerAnswer(body: unknown): NextResponse {
  return NextResponse.json(body, { headers: { 'cache-control': 'private, no-store' } });
}

const IdSchema = z.string().uuid();

/** An id from the address. One that is not an id names nothing, so it is not found. */
export function runnerIdFrom(value: string): string {
  const parsed = IdSchema.safeParse(value);
  if (!parsed.success) throw createError.notFound('Not found');
  return parsed.data;
}

export function translateRunnerError(error: unknown): never {
  if (error instanceof ImprovementTaskNotFoundError || error instanceof DeploymentNotFoundError) {
    throw createError.notFound('Not found');
  }
  if (error instanceof RunnerNotSeenError) throw createError.conflict(error.message);
  throw error;
}
