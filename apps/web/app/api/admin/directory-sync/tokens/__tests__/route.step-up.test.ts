import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
type ScanModule0 = typeof import('@/lib/rate-limit');
type ScanModule1 = typeof import('@/lib/csrf');
type ScanModule2 = typeof import('@/lib/security-audit');
type ScanModule3 = typeof import('@/app/api/admin/directory-sync/directory-sync-access');

vi.mock('server-only', () => ({}));
process.env['CSRF_SECRET'] = 'directory-token-gate-secret-long-enough-x';

const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const CONNECTION_ID = '33333333-3333-4333-8333-333333333333';
const ADMIN_ID = 'directory-admin';

const access = vi.hoisted(() => ({ db: null as unknown }));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  recordAuditEvent: vi.fn(async () => undefined),
  logSecurityEvent: vi.fn(async () => undefined),
}));
vi.mock('@/app/api/admin/directory-sync/directory-sync-access', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  requireDirectorySyncAdmin: vi.fn(async () => ({
    db: access.db,
    userId: ADMIN_ID,
    organizationId: ORGANIZATION_ID,
    role: 'owner',
    plan: 'enterprise',
  })),
}));

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { createFakeScimDb } from '@/app/api/scim/v2/__tests__/fake-scim-db';
import { POST as mintToken } from '../route';
import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { createStepUpGrant, resetStepUpSigningKeyCache } from '@/lib/server/step-up/grant-token';

const BASE = 'http://localhost:3000/api/admin/directory-sync/tokens';
const OTHER_ORGANIZATION_ID = '99999999-9999-4999-8999-999999999999';

function proofFor(
  resourceId: string,
  options: {
    userId?: string;
    action?: 'api_credential.reveal' | 'organization.member_role_change';
  } = {},
): string {
  return createStepUpGrant({
    userId: options.userId ?? ADMIN_ID,
    action: options.action ?? 'api_credential.reveal',
    resourceId,
    method: 'second_factor',
  }).token;
}

function mint(proof?: string) {
  return mintToken(
    new NextRequest(BASE, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(proof ? { [STEP_UP_TOKEN_HEADER]: proof } : {}),
      },
      body: JSON.stringify({ connectionId: CONNECTION_ID, name: 'Okta production' }),
    }),
  );
}

async function expectStepUpRefusal(response: Response, db: { tokens: () => number }) {
  expect(response.status).toBe(403);
  const body = (await response.json()) as {
    error: { code: string; details?: { action?: string } };
  };
  expect(body.error.code).toBe('STEP_UP_REQUIRED');
  expect(body.error.details?.action).toBe('api_credential.reveal');
  expect(db.tokens()).toBe(0);
}

describe('minting a directory sync token asks for a fresh proof', () => {
  let tokens: () => number;

  beforeEach(() => {
    resetStepUpSigningKeyCache();
    const fake = createFakeScimDb({
      directory_sync_connections: [{ id: CONNECTION_ID, organization_id: ORGANIZATION_ID }],
    });
    access.db = fake.adapter as unknown as DatabaseAdapter;
    tokens = () => fake.state.scim_tokens?.length ?? 0;
  });

  it('refuses with no proof and mints nothing', async () => {
    await expectStepUpRefusal(await mint(), { tokens: () => tokens() });
  });

  it('refuses a proof for another organization', async () => {
    await expectStepUpRefusal(await mint(proofFor(OTHER_ORGANIZATION_ID)), {
      tokens: () => tokens(),
    });
  });

  it('refuses a proof for another action', async () => {
    await expectStepUpRefusal(
      await mint(proofFor(ORGANIZATION_ID, { action: 'organization.member_role_change' })),
      { tokens: () => tokens() },
    );
  });

  it('refuses a proof another administrator minted', async () => {
    await expectStepUpRefusal(await mint(proofFor(ORGANIZATION_ID, { userId: 'other-admin' })), {
      tokens: () => tokens(),
    });
  });

  it('mints the token with a fresh proof for the organization', async () => {
    const response = await mint(proofFor(ORGANIZATION_ID));

    expect(response.status).toBe(201);
    expect(((await response.json()) as { raw_token: string }).raw_token).toBeTruthy();
  });
});
