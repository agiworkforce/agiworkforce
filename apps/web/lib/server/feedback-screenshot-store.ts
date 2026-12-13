import 'server-only';

import { z } from 'zod';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import {
  CLEAR_FEEDBACK_SCREENSHOT_SQL,
  RECORD_FEEDBACK_SCREENSHOT_SQL,
} from '@/lib/server/feedback-screenshot-cleanup';
import {
  deletePrivateObject,
  isPrivateObjectStorageConfigured,
  putPrivateObject,
} from '@/lib/server/object-storage';
import { secureFilenameSegment } from '@/lib/secure-random';

const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024;
const MAX_SCREENSHOT_DATA_URL_CHARS = Math.ceil((MAX_SCREENSHOT_BYTES * 4) / 3) + 64;
const SCREENSHOT_DATA_URL = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/u;
const SCREENSHOT_KEY_PREFIX = 'feedback';

export const INSERT_FEEDBACK_SQL = `insert into public.feedback (user_id, subject, message, metadata)
       values ($1, $2, $3, $4::jsonb)`;

export const FeedbackScreenshotSchema = z.object({
  data_url: z.string().max(MAX_SCREENSHOT_DATA_URL_CHARS),
});

export async function storeFeedbackScreenshot(
  db: DatabaseAdapter,
  dataUrl: string,
  userId: string | null,
): Promise<string | null> {
  const match = SCREENSHOT_DATA_URL.exec(dataUrl);
  if (!match) throw createError.badRequest('Screenshot must be a PNG, JPEG or WebP data URL');
  const [, format, base64] = match as unknown as [string, string, string];
  const data = Buffer.from(base64, 'base64');
  if (data.byteLength === 0 || data.byteLength > MAX_SCREENSHOT_BYTES) {
    throw createError.badRequest('Screenshot must be under 4 MiB');
  }
  if (!isPrivateObjectStorageConfigured()) {
    logger.warn('feedback screenshot dropped: private object storage is not configured');
    return null;
  }
  const extension = format === 'jpeg' ? 'jpg' : format;
  const key = `${SCREENSHOT_KEY_PREFIX}/${userId ?? 'anonymous'}/${Date.now()}_${secureFilenameSegment()}.${extension}`;
  try {
    await db.execute(RECORD_FEEDBACK_SCREENSHOT_SQL, [key, userId]);
  } catch (error) {
    logger.error(
      { error, userId },
      'feedback screenshot dropped: its cleanup record could not be written',
    );
    return null;
  }
  try {
    await putPrivateObject({
      key,
      data,
      contentType: `image/${format}`,
      contentLength: data.byteLength,
    });
  } catch (error) {
    await discardFeedbackScreenshot(db, key, userId);
    throw error;
  }
  return key;
}

export async function discardFeedbackScreenshot(
  db: DatabaseAdapter,
  key: string,
  userId: string | null,
): Promise<void> {
  try {
    await deletePrivateObject(key);
  } catch (error) {
    logger.error(
      { error, userId, objectKey: key },
      'Failed to discard the screenshot of a feedback report that was not stored; its cleanup record stays for the sweep',
    );
    return;
  }
  try {
    await db.execute(CLEAR_FEEDBACK_SCREENSHOT_SQL, [key]);
  } catch (error) {
    logger.warn(
      { error, userId, objectKey: key },
      'The cleanup record of a discarded feedback screenshot could not be cleared; the sweep clears it',
    );
  }
}

export async function insertFeedbackReport(
  db: DatabaseAdapter,
  row: unknown[],
  screenshotKey: string | null,
): Promise<void> {
  if (!screenshotKey) {
    await db.query(INSERT_FEEDBACK_SQL, row);
    return;
  }
  await db.transaction(async (tx) => {
    await tx.execute(INSERT_FEEDBACK_SQL, row);
    await tx.execute(CLEAR_FEEDBACK_SCREENSHOT_SQL, [screenshotKey]);
  });
}
