import { describe, expect, it, vi } from 'vitest';

import { agentComputerPath, createAgentComputerApi } from '../services/agent-computer-client';

const AGENT_ID = '0190a000-0000-7000-8000-0000000000a1';

function viewBody(holder: 'agent' | 'person', password: string) {
  return {
    control: { holder, epoch: 4 },
    stream: {
      websocketUrl: 'wss://6080-sbx.example.test/websockify',
      password,
      viewOnly: holder === 'agent',
    },
  };
}

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

function harness(...replies: Response[]) {
  const fetchMock = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
  for (const next of replies) fetchMock.mockResolvedValueOnce(next);
  const mutationHeaders = vi.fn(async () => ({
    'X-CSRF-Token': 'csrf',
    Authorization: 'Bearer t',
  }));
  const api = createAgentComputerApi(AGENT_ID, {
    fetch: (input, init) => fetchMock(String(input), init),
    mutationHeaders,
  });
  return { api, fetchMock, mutationHeaders };
}

describe('createAgentComputerApi', () => {
  it('opens the view with a POST that is never cached and puts nothing in the address', async () => {
    const { api, fetchMock } = harness(reply(viewBody('agent', 'Abcd2345')));
    const opened = await api.open();
    expect(opened.stream.password).toBe('Abcd2345');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`${agentComputerPath(AGENT_ID, 'view')}`);
    expect(String(url)).not.toContain('Abcd2345');
    expect(init).toMatchObject({ method: 'POST', cache: 'no-store' });
  });

  it('asks for a take over and a return on the control route', async () => {
    const { api, fetchMock } = harness(
      reply(viewBody('person', 'Fullpw23')),
      reply(viewBody('agent', 'Viewpw23')),
    );
    await api.take();
    await api.giveBack();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      agentComputerPath(AGENT_ID, 'control'),
      agentComputerPath(AGENT_ID, 'control'),
    ]);
    expect(fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([
      { action: 'take' },
      { action: 'return' },
    ]);
  });

  it('passes on what the server did about the waiting run', async () => {
    const { api } = harness(
      reply({ ...viewBody('agent', 'Viewpw23'), continuation: 'started' }),
      reply(viewBody('agent', 'Viewpw24')),
    );
    expect((await api.giveBack()).continuation).toBe('started');
    expect((await api.giveBack()).continuation).toBeUndefined();
  });

  it('refuses a continuation outcome it does not know', async () => {
    const { api } = harness(reply({ ...viewBody('agent', 'Viewpw23'), continuation: 'maybe' }));
    await expect(api.giveBack()).rejects.toThrow();
  });

  it('sends wake on the computer route', async () => {
    const { api, fetchMock } = harness(reply({ computer: {} }));
    await api.wake();
    expect(fetchMock.mock.calls[0]![0]).toBe(agentComputerPath(AGENT_ID));
    expect(JSON.parse(String(fetchMock.mock.calls[0]![1]?.body))).toEqual({ action: 'wake' });
  });

  it('sends a closing release in the same tick, with the session cookie and no old sign-in token', async () => {
    const { api, fetchMock, mutationHeaders } = harness(
      reply(viewBody('person', 'Fullpw23')),
      reply(viewBody('agent', 'Viewpw23')),
    );
    await api.take();
    mutationHeaders.mockClear();
    const releasing = api.giveBack({ keepalive: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(mutationHeaders).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls[1]![1]).toMatchObject({
      keepalive: true,
      credentials: 'same-origin',
      headers: { 'X-CSRF-Token': 'csrf' },
    });
    const sent = fetchMock.mock.calls[1]![1]!.headers as Record<string, string>;
    expect(Object.keys(sent).map((name) => name.toLowerCase())).not.toContain('authorization');
    await releasing;
  });

  it('reads the server message from a failed request', async () => {
    const { api } = harness(
      reply({ error: { message: 'Resume the agent to use its cloud computer.' } }, 409),
    );
    await expect(api.open()).rejects.toThrow('Resume the agent to use its cloud computer.');
  });

  it('refuses a stream that is not a secure websocket', async () => {
    const insecure = viewBody('agent', 'Abcd2345');
    insecure.stream.websocketUrl = 'ws://6080-sbx.example.test/websockify';
    const { api } = harness(reply(insecure));
    await expect(api.open()).rejects.toThrow();
  });
});
