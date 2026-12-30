import 'server-only';

import crypto from 'node:crypto';
import type {
  DeviceAuthorizationLookupResponse,
  DeviceAuthorizationStartResponseWire,
} from '@agiworkforce/cloud-contracts';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { NextRequest, NextResponse } from 'next/server';

import { getClerkAuthUser } from '@/lib/api-auth';
import { handleCorsPreflightRequest, withCorsAndSecurityHeaders } from '@/lib/cors';
import { withErrorHandler } from '@/lib/error-handler';
import { logger } from '@/lib/logger';
import { withRateLimit } from '@/lib/rate-limit';
import { getNeonDb } from '@/lib/server/neon-db';
import { pseudonymizeIdentifier } from '@/lib/server/pseudonymize';
import { generateCliUserCode } from '@/lib/server/device-codes';
import { CLI_USER_CODE_PATTERN } from '@/lib/validations/device';
import { DEVICE_CODE_EXPIRES_SECONDS, DEVICE_POLL_INTERVAL_SECONDS } from '../grant-policy';
import { publicOrigin } from '@/lib/server/public-origin';

export const runtime = 'nodejs';

const DEVICE_SURFACES = {
  cli: { name: PRODUCT_NAMES.cli, type: 'cli' },
  desktop: { name: PRODUCT_NAMES.desktop, type: 'desktop' },
  vscode: { name: PRODUCT_NAMES.code, type: 'vscode' },
  chrome: { name: PRODUCT_NAMES.extension, type: 'chrome' },
} as const;

type DeviceSurface = keyof typeof DEVICE_SURFACES;

interface DeviceAuthorizationLookupRow {
  device_type: string;
  status: string;
  expires_at: string;
}

const DEVICE_AUTHORIZATION_SCOPES = [
  {
    id: 'account:read',
    label: 'Account identity and plan',
    description: 'Read the account name, email, plan, and usage shown in this client.',
  },
  {
    id: 'managed-cloud:use',
    label: 'AGI Managed Cloud',
    description:
      'Use account-backed AGI Cloud features on this device, subject to plan and workspace permissions.',
  },
] as const;

async function handleDeviceCodeStart(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'device-link');
  if (rateLimitResponse) return rateLimitResponse;

  const bodyText = await request.text();
  let rawBody: unknown = {};
  if (bodyText !== '') {
    try {
      rawBody = JSON.parse(bodyText) as unknown;
    } catch {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
    }
  }
  const surfaceValue =
    rawBody !== null && typeof rawBody === 'object' && !Array.isArray(rawBody)
      ? (rawBody as Record<string, unknown>)['surface']
      : undefined;
  if (
    surfaceValue !== undefined &&
    (typeof surfaceValue !== 'string' || !Object.hasOwn(DEVICE_SURFACES, surfaceValue))
  ) {
    return NextResponse.json({ error: 'Invalid device surface' }, { status: 400 });
  }
  const surface = (surfaceValue ?? 'cli') as DeviceSurface;
  const device = DEVICE_SURFACES[surface];

  const deviceCode = crypto.randomUUID();
  const userCode = generateCliUserCode();
  const expiresAt = new Date(Date.now() + DEVICE_CODE_EXPIRES_SECONDS * 1000).toISOString();

  const db = getNeonDb();
  await db.execute(
    `INSERT INTO device_authorization_codes
       (device_id, device_name, device_type, user_code, status, expires_at)
     VALUES ($1, $2, $3, $4, 'pending', $5)`,
    [deviceCode, device.name, device.type, userCode, expiresAt],
  );

  const verificationUri = `${publicOrigin(request)}/auth/device`;
  const verificationParams = new URLSearchParams({
    user_code: userCode,
    surface,
  });
  const deviceRef = pseudonymizeIdentifier(deviceCode, 'device-code', 12);
  logger.info({ deviceRef, surface }, 'Device code issued');

  return NextResponse.json(
    {
      device_code: deviceCode,
      user_code: userCode,
      verification_uri: verificationUri,
      verification_uri_complete: `${verificationUri}?${verificationParams.toString()}`,
      interval: DEVICE_POLL_INTERVAL_SECONDS,
      expires_in: DEVICE_CODE_EXPIRES_SECONDS,
    } satisfies DeviceAuthorizationStartResponseWire,
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

async function handleDeviceCodeLookup(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'device-code-lookup');
  if (rateLimitResponse) return rateLimitResponse;

  await getClerkAuthUser(request);

  const userCode = new URL(request.url).searchParams.get('user_code')?.trim().toUpperCase() ?? '';
  if (!CLI_USER_CODE_PATTERN.test(userCode)) {
    return NextResponse.json({ error: 'Invalid device code format' }, { status: 400 });
  }

  const db = getNeonDb();
  const records = await db.query<DeviceAuthorizationLookupRow>(
    `SELECT device_type, status, expires_at
       FROM device_authorization_codes
      WHERE user_code = $1`,
    [userCode],
  );
  const record = records[0];
  if (!record) {
    return NextResponse.json(
      { error: 'Code not found or expired. Check the requesting app and try again.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (record.status !== 'pending') {
    return NextResponse.json(
      { error: 'This device code has already been processed' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (new Date(record.expires_at) < new Date()) {
    await db.execute(
      `UPDATE device_authorization_codes
          SET status = 'expired', updated_at = $1
        WHERE user_code = $2
          AND status = 'pending'`,
      [new Date().toISOString(), userCode],
    );
    return NextResponse.json(
      { error: 'Code has expired. Start sign-in again from the requesting app.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const registeredDevice = Object.values(DEVICE_SURFACES).find(
    (device) => device.type === record.device_type,
  );
  const client = registeredDevice ?? {
    name: 'Unknown AGI client',
    type: 'unknown',
  };

  return NextResponse.json(
    {
      user_code: userCode,
      client,
      scopes: [...DEVICE_AUTHORIZATION_SCOPES],
      expires_at: record.expires_at,
    } satisfies DeviceAuthorizationLookupResponse,
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

const postDeviceCodeStart = withErrorHandler(handleDeviceCodeStart);
const getDeviceCodeLookup = withErrorHandler(handleDeviceCodeLookup);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const response = await getDeviceCodeLookup(request);
  return withCorsAndSecurityHeaders(response as NextResponse, request);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const response = await postDeviceCodeStart(request);
  return withCorsAndSecurityHeaders(response as NextResponse, request);
}

export async function OPTIONS(request: NextRequest) {
  const preflightResponse = handleCorsPreflightRequest(request);
  return preflightResponse || new NextResponse(null, { status: 204 });
}
