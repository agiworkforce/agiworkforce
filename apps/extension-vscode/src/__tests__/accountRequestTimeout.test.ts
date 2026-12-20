import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_REQUEST_TIMEOUT_MS, accountRequestSignal } from '../platform/platformHeaders';
import { createExtensionConnectorsClient } from '../features/connectors/connectorsClient';
import { createExtensionArtifactsWorkspace } from '../features/artifacts/artifactsClient';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A fetch that never answers on its own and fails when its signal fires. */
function hangingFetch() {
  return vi.fn(
    (_input: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      }),
  );
}

describe('short account requests have a deadline', () => {
  it('gives each request its own signal with the shared limit', () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const first = accountRequestSignal();
    const second = accountRequestSignal();
    expect(first).not.toBe(second);
    expect(timeout).toHaveBeenCalledWith(ACCOUNT_REQUEST_TIMEOUT_MS);
    expect(ACCOUNT_REQUEST_TIMEOUT_MS).toBeGreaterThan(0);
  });

  it('ends a connectors list that never answers instead of waiting forever', async () => {
    const controller = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    const fetchMock = hangingFetch();
    vi.stubGlobal('fetch', fetchMock);

    const pending = createExtensionConnectorsClient('token').listConnectors();
    controller.abort(new DOMException('The operation timed out.', 'TimeoutError'));

    await expect(pending).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
  });

  it('ends an artifacts list that never answers', async () => {
    const controller = new AbortController();
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    vi.stubGlobal('fetch', hangingFetch());

    const pending = createExtensionArtifactsWorkspace('token').index.listArtifacts();
    controller.abort(new DOMException('The operation timed out.', 'TimeoutError'));

    await expect(pending).rejects.toMatchObject({ name: 'TimeoutError' });
  });
});
