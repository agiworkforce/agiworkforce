import { Buffer } from 'node:buffer';
import { z } from 'zod';
import { createError } from '@/lib/errors';
import type { CloudAgentRunCursor } from '@/lib/services/cloud-agent-run-service';

const CursorSchema = z.object({
  updatedAt: z.string().datetime(),
  id: z.string().uuid(),
});

/** The opaque page token a run list hands back and takes again. */
export function decodeCloudAgentRunCursor(raw: string | null): CloudAgentRunCursor | undefined {
  if (!raw) return undefined;
  if (raw.length > 512 || !/^[A-Za-z0-9_-]+$/.test(raw)) {
    throw createError.validation('Invalid Cloud task cursor');
  }
  try {
    const decoded: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    const parsed = CursorSchema.safeParse(decoded);
    if (!parsed.success) throw new Error('invalid cursor payload');
    return parsed.data;
  } catch {
    throw createError.validation('Invalid Cloud task cursor');
  }
}

export function encodeCloudAgentRunCursor(cursor: CloudAgentRunCursor | null): string | null {
  return cursor ? Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url') : null;
}
