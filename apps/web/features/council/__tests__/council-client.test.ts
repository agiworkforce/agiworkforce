import { afterEach, expect, it, vi } from 'vitest';

type CsrfModule = typeof import('@/lib/client/csrf');

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async (headers: HeadersInit) => headers,
}));
vi.mock('@shared/lib/get-auth-token', () => ({ getAuthToken: async () => 'fixture-token' }));

import { SURFACE_REQUEST_HEADER } from '@agiworkforce/cloud-contracts';

import * as host from '@/features/desktop-host/lib/host';
import { councilApi } from '../lib/council-client';
import { RUN_ID, runFixture } from './council-fixtures';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  [false, 'web'],
  [true, 'desktop'],
])('says which app asks with every request, reads included (desktop: %s)', async (desktop, app) => {
  vi.spyOn(host, 'isDesktopHost').mockReturnValue(desktop);
  const fetched = vi.fn(async (_path: string, init: RequestInit) =>
    Response.json(init.method === 'GET' ? { changed: false, revision: 7 } : { run: runFixture() }),
  );
  vi.stubGlobal('fetch', fetched);
  await councilApi.poll(RUN_ID, 7);
  await councilApi.act(RUN_ID, { action: 'pause' });
  expect(fetched.mock.calls.map(([, init]) => init.headers)).toEqual([
    expect.objectContaining({ [SURFACE_REQUEST_HEADER]: app }),
    expect.objectContaining({ [SURFACE_REQUEST_HEADER]: app }),
  ]);
});

it('keeps what the server words for the person, also in a fault, and nothing else of one', async () => {
  const fail = (body: unknown) => {
    vi.stubGlobal('fetch', async () => Response.json(body, { status: 503 }));
    return councilApi.poll(RUN_ID, 7).catch((error: Error) => error.message);
  };
  const message = 'Council is switched off while we look into a problem.';
  expect(await fail({ error: { code: 'council_turned_off', message } })).toBe(message);
  expect(await fail({ error: { message: 'upstream connect error' } })).toBe('');
  expect(await fail({ error: 'upstream connect error' })).toBe('');
});
