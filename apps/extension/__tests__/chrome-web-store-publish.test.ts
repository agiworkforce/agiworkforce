import { describe, expect, it, vi } from 'vitest';
import { publishChromeWebStore } from '../scripts/publish-chrome-web-store.mjs';

const extensionId = 'abcdefghijklmnopabcdefghijklmnop';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function releaseOptions(fetchImpl: typeof fetch) {
  return {
    accessToken: 'short-lived-oidc-access-token',
    publisherId: 'publisher_123',
    extensionId,
    expectedVersion: '1.2.0',
    packageBytes: Buffer.from('verified zip bytes'),
    fetchImpl,
    sleep: vi.fn(async () => undefined),
  };
}

// The store's answer to tag v-ext-0.0.3 (run 44929130411), trimmed to the parts the publisher reads.
function heldResponse(reasons: string[]) {
  return jsonResponse(
    {
      error: {
        code: 400,
        status: 'FAILED_PRECONDITION',
        details: [
          {
            '@type': 'type.googleapis.com/google.rpc.ErrorInfo',
            reason: 'MANUAL_CONFIRMATION_REQUIRED',
            domain: 'chromewebstore.googleapis.com',
          },
          {
            '@type': 'type.googleapis.com/google.chrome.webstore.v2.WarningsInfo',
            warnings: reasons.map((reason) => ({ reason, description: reason })),
          },
        ],
      },
    },
    400,
  );
}

function uploadedThen(...publishResponses: Response[]) {
  const fetchImpl = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(jsonResponse({ itemId: extensionId }))
    .mockResolvedValueOnce(
      jsonResponse({ itemId: extensionId, crxVersion: '1.2.0', uploadState: 'SUCCEEDED' }),
    );
  for (const response of publishResponses) fetchImpl.mockResolvedValueOnce(response);
  return fetchImpl;
}

describe('the store warnings a release accepts (D-2026-12-12-03)', () => {
  it('resubmits past the broad host warning alone and reports it', async () => {
    const fetchImpl = uploadedThen(
      heldResponse(['BROAD_HOST_USAGE']),
      jsonResponse({ itemId: extensionId, state: 'PENDING_REVIEW' }),
    );
    const result = await publishChromeWebStore(releaseOptions(fetchImpl));
    expect(result).toMatchObject({
      outcome: 'submitted',
      state: 'PENDING_REVIEW',
      acceptedWarnings: ['BROAD_HOST_USAGE'],
    });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    const bodies = fetchImpl.mock.calls.slice(2).map(([, init]) => JSON.parse(String(init?.body)));
    expect(bodies.map((body) => body.blockOnWarnings)).toEqual([true, false]);
    expect(bodies.every((body) => body.skipReview === false)).toBe(true);
  });

  it('still stops on any other warning, alone or beside the broad host one', async () => {
    for (const reasons of [['SOME_OTHER_WARNING'], ['BROAD_HOST_USAGE', 'SOME_OTHER_WARNING']]) {
      const fetchImpl = uploadedThen(heldResponse(reasons));
      await expect(
        publishChromeWebStore(releaseOptions(fetchImpl)),
        reasons.join(),
      ).rejects.toThrow(/returned HTTP 400/);
      expect(fetchImpl).toHaveBeenCalledTimes(3);
    }
  });

  it('still stops on a refusal that is not a warning held for confirmation', async () => {
    const fetchImpl = uploadedThen(
      jsonResponse({ error: { code: 403, status: 'PERMISSION_DENIED' } }, 403),
    );
    await expect(publishChromeWebStore(releaseOptions(fetchImpl))).rejects.toThrow(
      /returned HTTP 403/,
    );
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});

describe('Chrome Web Store publisher', () => {
  it('uploads the exact package and submits it for review with warnings blocked first', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ itemId: extensionId }))
      .mockResolvedValueOnce(
        jsonResponse({ itemId: extensionId, crxVersion: '1.2.0', uploadState: 'SUCCEEDED' }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ itemId: extensionId, state: 'PENDING_REVIEW', warningInfo: {} }),
      );

    const result = await publishChromeWebStore(releaseOptions(fetchImpl));

    expect(result).toEqual({
      outcome: 'submitted',
      version: '1.2.0',
      state: 'PENDING_REVIEW',
      warnings: 0,
      acceptedWarnings: [],
    });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    const [uploadUrl, uploadRequest] = fetchImpl.mock.calls[1];
    expect(String(uploadUrl)).toContain(
      `/upload/v2/publishers/publisher_123/items/${extensionId}:upload`,
    );
    expect(uploadRequest?.headers).toMatchObject({
      Authorization: 'Bearer short-lived-oidc-access-token',
      'Content-Type': 'application/zip',
    });
    const [, publishRequest] = fetchImpl.mock.calls[2];
    expect(JSON.parse(String(publishRequest?.body))).toEqual({
      publishType: 'DEFAULT_PUBLISH',
      skipReview: false,
      blockOnWarnings: true,
    });
  });

  it('is idempotent when the requested version is already published or submitted', async () => {
    const publishedFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        publishedItemRevisionStatus: {
          state: 'PUBLISHED',
          distributionChannels: [{ crxVersion: '1.2.0' }],
        },
      }),
    );
    await expect(publishChromeWebStore(releaseOptions(publishedFetch))).resolves.toMatchObject({
      outcome: 'already-published',
    });
    expect(publishedFetch).toHaveBeenCalledOnce();

    const submittedFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        submittedItemRevisionStatus: {
          state: 'PENDING_REVIEW',
          distributionChannels: [{ crxVersion: '1.2.0' }],
        },
      }),
    );
    await expect(publishChromeWebStore(releaseOptions(submittedFetch))).resolves.toMatchObject({
      outcome: 'already-submitted',
      state: 'PENDING_REVIEW',
    });
    expect(submittedFetch).toHaveBeenCalledOnce();
  });

  it('polls bounded async uploads and fails closed on policy or version conflicts', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ itemId: extensionId }))
      .mockResolvedValueOnce(jsonResponse({ uploadState: 'IN_PROGRESS' }))
      .mockResolvedValueOnce(jsonResponse({ lastAsyncUploadState: 'IN_PROGRESS' }))
      .mockResolvedValueOnce(jsonResponse({ lastAsyncUploadState: 'SUCCEEDED' }))
      .mockResolvedValueOnce(jsonResponse({ itemId: extensionId, state: 'PENDING_REVIEW' }));
    const options = releaseOptions(fetchImpl);

    await expect(publishChromeWebStore(options)).resolves.toMatchObject({ outcome: 'submitted' });
    expect(options.sleep).toHaveBeenCalledWith(5_000);

    const warnedFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(jsonResponse({ warned: true }));
    await expect(publishChromeWebStore(releaseOptions(warnedFetch))).rejects.toThrow(
      /policy warning/i,
    );

    const conflictFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        submittedItemRevisionStatus: {
          distributionChannels: [{ crxVersion: '1.1.9' }],
        },
      }),
    );
    await expect(publishChromeWebStore(releaseOptions(conflictFetch))).rejects.toThrow(
      /resolve it before uploading 1\.2\.0/i,
    );
  });

  it('never reports a rejected version as submitted', async () => {
    const rejectedFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      jsonResponse({
        submittedItemRevisionStatus: {
          state: 'REJECTED',
          distributionChannels: [{ crxVersion: '1.2.0' }],
        },
      }),
    );

    await expect(publishChromeWebStore(releaseOptions(rejectedFetch))).rejects.toThrow(
      /rejected version 1\.2\.0/i,
    );
    expect(rejectedFetch).toHaveBeenCalledOnce();
  });

  it.each(['PUBLISHED', 'REJECTED', 'CANCELLED'])(
    'uploads past an earlier version whose submission is %s',
    async (state) => {
      const fetchImpl = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          jsonResponse({
            submittedItemRevisionStatus: {
              state,
              distributionChannels: [{ crxVersion: '1.1.9' }],
            },
          }),
        )
        .mockResolvedValueOnce(
          jsonResponse({ itemId: extensionId, crxVersion: '1.2.0', uploadState: 'SUCCEEDED' }),
        )
        .mockResolvedValueOnce(jsonResponse({ itemId: extensionId, state: 'PENDING_REVIEW' }));

      await expect(publishChromeWebStore(releaseOptions(fetchImpl))).resolves.toMatchObject({
        outcome: 'submitted',
        state: 'PENDING_REVIEW',
      });
      expect(fetchImpl).toHaveBeenCalledTimes(3);
    },
  );

  it('still refuses to upload past a version that is under review or staged', async () => {
    for (const state of ['PENDING_REVIEW', 'STAGED']) {
      const fetchImpl = vi.fn<typeof fetch>().mockResolvedValueOnce(
        jsonResponse({
          submittedItemRevisionStatus: {
            state,
            distributionChannels: [{ crxVersion: '1.1.9' }],
          },
        }),
      );
      await expect(publishChromeWebStore(releaseOptions(fetchImpl))).rejects.toThrow(
        /resolve it before uploading 1\.2\.0/i,
      );
      expect(fetchImpl).toHaveBeenCalledOnce();
    }
  });

  it('rejects malformed publisher or item identifiers before making a request', async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    await expect(
      publishChromeWebStore({ ...releaseOptions(fetchImpl), extensionId: '../../other-item' }),
    ).rejects.toThrow(/CWS_EXTENSION_ID/i);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
