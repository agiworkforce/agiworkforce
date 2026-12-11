import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { ADULT_ELIGIBILITY_REVIEW_PATH } from '@agiworkforce/cloud-contracts';
import { ACCOUNT_AGE_INELIGIBLE_MESSAGE } from '@agiworkforce/types';
import {
  ADULT_ELIGIBILITY_UNAVAILABLE_MESSAGE,
  adultEligibilityForGate,
} from '@/lib/server/adult-eligibility-gate';
import { ApiKeyService, ApiKeyRotationRefusal } from '@/lib/services/api-key-service';
import { SupportActionRefusal, type SupportActionResult } from '../types';

export async function assertApiKeyOwned(
  db: DatabaseAdapter,
  userId: string,
  keyId: string,
): Promise<void> {
  const rows = await db.query<{ id: string }>(
    `select id
       from public.api_keys
      where id = $1 and user_id = $2 and revoked_at is null
      limit 2`,
    [keyId, userId],
  );
  if (
    rows.length !== 1 ||
    typeof rows[0]?.id !== 'string' ||
    rows[0].id.toLowerCase() !== keyId.toLowerCase()
  ) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_TARGET_NOT_FOUND',
      404,
      'That API key is not on your account, or it has already been revoked.',
    );
  }
}

const AGE_REVIEW_RETURN_PATH = '/settings/account';

/**
 * Rotation mints a credential, and creation refuses an account without a
 * current 18 and over decision, so rotation does too, before the old key is
 * revoked: a refused rotation leaves the existing key as it was.
 */
async function assertAdultEligibleToRotate(userId: string): Promise<void> {
  const state = await adultEligibilityForGate(userId, 'api-key-rotate');
  if (state === 'confirmed') return;
  if (state === 'unavailable') {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNAVAILABLE',
      503,
      ADULT_ELIGIBILITY_UNAVAILABLE_MESSAGE,
    );
  }
  if (state === 'ineligible') {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNAVAILABLE',
      403,
      ACCOUNT_AGE_INELIGIBLE_MESSAGE,
    );
  }
  throw new SupportActionRefusal(
    'SUPPORT_ACTION_UNAVAILABLE',
    403,
    'Confirm your age, then ask again. Your current key was not changed.',
    {
      control: {
        label: 'Confirm your age',
        href: `${ADULT_ELIGIBILITY_REVIEW_PATH}?redirectTo=${encodeURIComponent(AGE_REVIEW_RETURN_PATH)}`,
      },
    },
  );
}

export async function executeRegenerateApiKey(args: {
  db: DatabaseAdapter;
  userId: string;
  keyId: string;
}): Promise<SupportActionResult> {
  const { db, userId, keyId } = args;
  await assertAdultEligibleToRotate(userId);
  let issued: Awaited<ReturnType<typeof ApiKeyService.rotateApiKey>>;
  try {
    issued = await ApiKeyService.rotateApiKey(db, userId, keyId);
  } catch (error) {
    if (!(error instanceof ApiKeyRotationRefusal)) throw error;
    if (error.reason === 'not_found') {
      throw new SupportActionRefusal(
        'SUPPORT_ACTION_TARGET_NOT_FOUND',
        404,
        'That API key is not on your account, or it has already been revoked.',
      );
    }
    if (error.reason === 'changed') {
      throw new SupportActionRefusal(
        'SUPPORT_ACTION_TARGET_NOT_FOUND',
        409,
        'That API key changed while it was being regenerated. Ask again with the current key.',
      );
    }
    if (error.reason === 'permissions') {
      throw new SupportActionRefusal(
        'SUPPORT_ACTION_UNAVAILABLE',
        409,
        'That key uses a set of permissions this version no longer issues, so it cannot be regenerated automatically. Create a replacement in Settings and revoke the old one there.',
      );
    }
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNAVAILABLE',
      409,
      'That key cannot be regenerated with its existing expiry and project. Create a replacement in Settings and revoke the old one there.',
    );
  }
  const { apiKey, rawKey } = issued;

  return {
    kind: 'secret_once',
    message:
      'Your old key is revoked and a new one is issued with the same name, scopes, expiry and project. Copy it now, it is not shown again and is not stored in plain text.',
    apiKey: { id: apiKey.id, name: apiKey.name, keyPrefix: apiKey.key_prefix },
    fullKey: rawKey,
    doNotPersist: true,
  };
}
