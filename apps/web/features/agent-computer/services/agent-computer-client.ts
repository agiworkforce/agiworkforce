import {
  AgentComputerActionRequestSchema,
  AgentComputerControlRequestSchema,
  AgentComputerViewResponseSchema,
} from '@agiworkforce/cloud-contracts';

import { getAuthToken } from '@shared/lib/get-auth-token';
import { addCsrfHeaders } from '@/lib/client/csrf';

import type { AgentComputerApi, ComputerView } from '../lib/agent-computer-controller';

// The sandbox stream is a secure websocket or nothing: the page never connects to anything else.
const ComputerViewResponseSchema = AgentComputerViewResponseSchema.refine(
  (view) => view.stream.websocketUrl.startsWith('wss://') && URL.canParse(view.stream.websocketUrl),
  { message: 'The live view address is not a secure websocket.' },
);

export interface AgentComputerClientIo {
  fetch: typeof fetch;
  /** The headers a mutation needs: the sign-in token and the CSRF token. */
  mutationHeaders: () => Promise<Record<string, string>>;
}

async function defaultMutationHeaders(): Promise<Record<string, string>> {
  const token = await getAuthToken();
  const headers = await addCsrfHeaders({
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  });
  return headers as Record<string, string>;
}

const defaultIo = (): AgentComputerClientIo => ({
  fetch: (input, init) => fetch(input, init),
  mutationHeaders: defaultMutationHeaders,
});

async function failure(response: Response): Promise<Error> {
  const body: unknown = await response.json().catch(() => null);
  const message =
    body &&
    typeof body === 'object' &&
    'error' in body &&
    typeof (body as { error?: { message?: unknown } }).error?.message === 'string'
      ? (body as { error: { message: string } }).error.message
      : `The request failed (${response.status}).`;
  return new Error(message);
}

export function agentComputerPath(agentId: string, leaf = ''): string {
  return `/api/custom-agents/${encodeURIComponent(agentId)}/computer${leaf ? `/${leaf}` : ''}`;
}

/**
 * The routes of an agent's cloud computer. Every response is `no-store` and
 * its credentials stay in the returned value: nothing here caches or logs a
 * password.
 *
 * Headers from the latest request are kept so a page that is closing can send
 * the release in the same tick, without awaiting a token the page will not
 * live to fetch. Each wake refreshes them while the person holds control.
 */
export function createAgentComputerApi(
  agentId: string,
  io: AgentComputerClientIo = defaultIo(),
): AgentComputerApi {
  let latestHeaders: Record<string, string> | null = null;

  const post = async (
    leaf: string,
    body: unknown,
    keepalive: boolean,
    ready: Record<string, string> | null,
  ): Promise<Response> => {
    const headers = ready ?? (await io.mutationHeaders());
    latestHeaders = headers;
    const response = await io.fetch(agentComputerPath(agentId, leaf), {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify(body),
      ...(keepalive ? { keepalive: true } : {}),
    });
    if (!response.ok) throw await failure(response);
    return response;
  };

  const view = async (response: Response): Promise<ComputerView> =>
    ComputerViewResponseSchema.parse(await response.json());

  return {
    open: async () => view(await post('view', {}, false, null)),
    take: async () =>
      view(
        await post(
          'control',
          AgentComputerControlRequestSchema.parse({ action: 'take' }),
          false,
          null,
        ),
      ),
    giveBack: async (options) =>
      view(
        await post(
          'control',
          AgentComputerControlRequestSchema.parse({ action: 'return' }),
          options?.keepalive === true,
          options?.keepalive === true ? latestHeaders : null,
        ),
      ),
    wake: async () => {
      await post('', AgentComputerActionRequestSchema.parse({ action: 'wake' }), false, null);
    },
  };
}
