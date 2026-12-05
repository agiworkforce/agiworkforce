import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACCOUNT_SECURITY_HANDOFF_RETURN_PATH,
  accountSecurityHandoffPageHref,
} from '@agiworkforce/cloud-contracts/account-security';
import { DESKTOP_DEEP_LINK_SCHEME } from '@agiworkforce/local-runtime-contract';
import { addCsrfHeaders } from '@/lib/client/csrf';
import {
  readPendingDesktopHandoffReturn,
  startDesktopHandoff,
  type PendingDesktopHandoff,
} from './account-security-client';

vi.mock('@simplewebauthn/browser', () => ({
  browserSupportsWebAuthn: vi.fn(),
  startAuthentication: vi.fn(),
  startRegistration: vi.fn(),
}));
type CsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: vi.fn(),
}));

const fetchMock = vi.fn<typeof fetch>();
const opened = 'h'.repeat(43);
const returnLink = (handoff: string, code = 'fixture-code') =>
  `${DESKTOP_DEEP_LINK_SCHEME}://${ACCOUNT_SECURITY_HANDOFF_RETURN_PATH}?handoff=${handoff}&code=${code}`;
const pending: PendingDesktopHandoff = {
  url: `http://localhost:3000${accountSecurityHandoffPageHref(opened)}`,
  handoff: opened,
  codeVerifier: 'fixture-verifier',
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  vi.mocked(addCsrfHeaders).mockResolvedValue({
    'Content-Type': 'application/json',
    'x-csrf-token': 'fixture',
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('desktop browser-verification handoff', () => {
  it('remembers the handoff token of the page it opens', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ url: pending.url, expiresAt: '2026-12-05T00:00:00.000Z' })),
    );
    const started = await startDesktopHandoff();
    expect(started.handoff).toBe(opened);
    expect(started.url).toBe(pending.url);
  });

  it('completes only the return link that names the pending handoff', () => {
    expect(readPendingDesktopHandoffReturn(returnLink(opened), pending)).toEqual({
      handoff: opened,
      code: 'fixture-code',
    });
  });

  it('ignores a well-formed return link for another handoff, so the pending one survives', () => {
    expect(readPendingDesktopHandoffReturn(returnLink('x'.repeat(43)), pending)).toBeNull();
  });

  it('ignores a return link when no handoff is pending', () => {
    expect(readPendingDesktopHandoffReturn(returnLink(opened), null)).toBeNull();
  });
});
