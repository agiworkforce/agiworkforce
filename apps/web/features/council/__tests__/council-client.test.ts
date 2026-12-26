import { afterEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/client/csrf', () => ({ addCsrfHeaders: async (headers: HeadersInit) => headers }));
vi.mock('@shared/lib/get-auth-token', () => ({ getAuthToken: async () => 'fixture-token' }));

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
    expect.objectContaining({ 'X-AGI-Surface': app }),
    expect.objectContaining({ 'X-AGI-Surface': app }),
  ]);
});
