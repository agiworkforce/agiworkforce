import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';

import {
  authenticatedRequestSurface,
  managedCloudSurfaceRefusal,
  resolveAuthenticatedSurface,
} from './request-surface';

/**
 * WEB-SEC-SCAN-2026-09-09-F88: the plan gate must not take the surface a
 * request's headers claim when the credential proves none. The resolver in
 * `free-chat-surface-policy.ts` only lets the header refine a surface the
 * credential already bound; these cases drive that resolver through the gate
 * the chat route actually applies.
 */

function request(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest('https://agiworkforce.com/api/llm/v1/chat/completions', {
    method: 'POST',
    headers,
  });
}

const UNPINNED = { token: 'eyJ.unbound.token' };

describe('the managed chat plan gate on a credential bound to no surface', () => {
  it.each(['web', 'mobile', 'desktop', 'chrome'] as const)(
    'refuses a Free caller whose header claims %s',
    async (claimed) => {
      const surface = resolveAuthenticatedSurface(request({ 'x-agi-surface': claimed }), UNPINNED);
      expect(surface).toBe('unknown');

      const refusal = managedCloudSurfaceRefusal('free', surface);
      expect(refusal?.status).toBe(403);
      await expect(refusal?.json()).resolves.toMatchObject({
        error: { code: 'managed_cloud_surface_unknown' },
      });
    },
  );

  it('refuses an IDE client header on an unpinned credential even on a paid plan', async () => {
    const surface = resolveAuthenticatedSurface(
      request({ 'x-client': 'vscode-extension' }),
      UNPINNED,
    );
    expect(surface).toBe('unknown');
    const refusal = managedCloudSurfaceRefusal('premium', surface);
    await expect(refusal?.json()).resolves.toMatchObject({
      error: { code: 'managed_cloud_surface_unknown' },
    });
  });

  it('keeps an API key on the API surface whatever its header claims', () => {
    expect(
      resolveAuthenticatedSurface(request({ 'x-agi-surface': 'web' }), { token: 'sk_live_abc' }),
    ).toBe('api');
    expect(managedCloudSurfaceRefusal('free', 'api')?.status).toBe(403);
  });

  it('admits the surface the credential proved', () => {
    const surface = resolveAuthenticatedSurface(request({ 'x-agi-surface': 'cli' }), {
      token: 'eyJ.web.token',
      boundSurface: 'web',
    });
    expect(surface).toBe('web');
    expect(managedCloudSurfaceRefusal('free', surface)).toBeNull();
  });

  it('treats a request nothing authenticated as unknown, never as its header', () => {
    expect(authenticatedRequestSurface(request({ 'x-agi-surface': 'web' }))).toBe('unknown');
  });
});
