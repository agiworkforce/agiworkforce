import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({ resolve: vi.fn(), fetch: vi.fn() }));

type OauthAccessModule = typeof import('@/lib/connectors/oauth-access');
type EgressModule = typeof import('@/lib/egress-policy');

vi.mock('@/lib/connectors/oauth-access', async (importOriginal) => ({
  ...(await importOriginal<OauthAccessModule>()),
  resolveConnectorAccessToken: mocks.resolve,
}));
vi.mock('@/lib/egress-policy', async (importOriginal) => ({
  ...(await importOriginal<EgressModule>()),
  assertResolvedPublicHostname: vi.fn(async () => undefined),
  pinnedPublicFetch: mocks.fetch,
}));

import { executeGraphTool } from '../microsoft-graph';

const GRAPH = 'https://graph.microsoft.com/v1.0';
const TOKEN_LINK = 'https://contoso.sharepoint.com/_layouts/15/download.aspx?tempauth=v1.short';
const ITEM = {
  id: 'item-1',
  name: 'plan.txt',
  size: 11,
  file: { mimeType: 'text/plain' },
  webUrl: 'https://contoso.sharepoint.com/plan.txt',
};

interface Call {
  url: string;
  authorization: string | undefined;
}

function calls(): Call[] {
  return mocks.fetch.mock.calls.map(([url, init]) => ({
    url: String(url),
    authorization: (init as { headers: Record<string, string> }).headers['Authorization'],
  }));
}

function answers(byUrl: (url: string) => Response) {
  mocks.fetch.mockImplementation(async (url: string) => byUrl(String(url)));
}

const readOneDrive = () =>
  executeGraphTool('user-1', 'onedrive', 'read_file', { item_id: 'item-1' });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.resolve.mockResolvedValue({ status: 'ready', accessToken: 'token', tokenType: 'Bearer' });
});

describe('reading a OneDrive or SharePoint file (CONNECTOR-GRAPH-PREAUTH-URLS-01)', () => {
  it('reads the file Graph sends directly, as it does from 2027-04-01', async () => {
    answers((url) =>
      url.endsWith('/content')
        ? new Response('hello there', { status: 200 })
        : Response.json({
            ...ITEM,
            '@microsoft.graph.downloadUrl': 'https://contoso.sharepoint.com/no-access',
          }),
    );

    const result = await readOneDrive();

    expect(result.isError).toBe(false);
    expect(result.content).toContain('hello there');
    expect(calls()).toEqual([
      {
        url: `${GRAPH}/me/drive/items/item-1?select=id,name,size,file,folder,webUrl`,
        authorization: 'Bearer token',
      },
      { url: `${GRAPH}/me/drive/items/item-1/content`, authorization: 'Bearer token' },
    ]);
  });

  it('follows the redirect Graph still answers with and keeps the token out of it', async () => {
    answers((url) => {
      if (url === TOKEN_LINK) return new Response('hello there', { status: 200 });
      return url.endsWith('/content')
        ? new Response(null, { status: 302, headers: { location: TOKEN_LINK } })
        : Response.json(ITEM);
    });

    const result = await readOneDrive();

    expect(result.content).toContain('hello there');
    expect(calls().at(-1)).toEqual({ url: TOKEN_LINK, authorization: undefined });
  });

  it('reads a SharePoint file through its drive', async () => {
    answers((url) =>
      url.endsWith('/content') ? new Response('hello there') : Response.json(ITEM),
    );

    const result = await executeGraphTool('user-1', 'sharepoint', 'read_file', {
      drive_id: 'drive-1',
      item_id: 'item-1',
    });

    expect(result.content).toContain('hello there');
    expect(calls().at(-1)?.url).toBe(`${GRAPH}/drives/drive-1/items/item-1/content`);
  });

  it('says so when the link does not give the file', async () => {
    answers((url) => {
      if (url === TOKEN_LINK) return new Response('', { status: 401 });
      return url.endsWith('/content')
        ? new Response(null, { status: 302, headers: { location: TOKEN_LINK } })
        : Response.json(ITEM);
    });

    expect(await readOneDrive()).toEqual({
      content: 'plan.txt could not be downloaded from Microsoft 365 right now.',
      isError: true,
    });
  });

  it('asks for a new sign-in when Graph refuses the token for the file', async () => {
    answers((url) =>
      url.endsWith('/content')
        ? Response.json({ error: { message: 'expired' } }, { status: 401 })
        : Response.json(ITEM),
    );

    const result = await readOneDrive();

    expect(result.isError).toBe(true);
    expect(result.content).toContain('authorization_expired');
  });

  it('does not ask for the content of a folder', async () => {
    answers(() => Response.json({ id: 'item-1', name: 'Plans', folder: { childCount: 2 } }));

    expect((await readOneDrive()).isError).toBe(true);
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
});
