// @vitest-environment node

import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { ChatRequest, StreamChunk } from '@agiworkforce/types';
import { safeExternalHref } from '@agiworkforce/unified-chat/citation-markers';
import { parseClassifierVerdict } from '@/lib/moderation/output-moderation';
import { buildServerProviderAdapter } from '@/lib/services/provider-adapter-service';
import { createModelServer, webEnvironment } from '../../../../scripts/qa/model-server.mjs';

/**
 * The test model of docs/qa stands in for paid providers only if the web
 * server's own adapters, given nothing but the printed settings, read it as they
 * read the real service. So each provider is asked through its real adapter.
 */

const PROVIDERS = ['openai', 'anthropic', 'google', 'openrouter', 'xai', 'qwen', 'groq'] as const;

let server: Server;
const seen: string[] = [];

beforeAll(async () => {
  server = createModelServer({ log: (line: string) => void seen.push(line), wordMs: 0 });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  for (const line of webEnvironment((server.address() as AddressInfo).port)) {
    const equals = line.indexOf('=');
    vi.stubEnv(line.slice(0, equals), line.slice(equals + 1));
  }
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise((resolve) => {
    server.close(resolve);
  });
});

async function ask(provider: string, text: string, extra: Partial<ChatRequest> = {}) {
  const chunks: StreamChunk[] = [];
  const request = {
    model: 'agi-test-model',
    messages: [{ role: 'user', content: [{ type: 'text', text }] }],
    maxTokens: 1024,
    ...extra,
  } as ChatRequest;
  for await (const chunk of buildServerProviderAdapter(provider).stream(
    request,
    AbortSignal.timeout(10_000),
  )) {
    chunks.push(chunk);
  }
  return {
    chunks,
    text: chunks.map((chunk) => (chunk.type === 'text-delta' ? chunk.delta : '')).join(''),
    stop: chunks.findLast((chunk) => chunk.type === 'stop'),
  };
}

describe.each(PROVIDERS)('the test model through the %s adapter', (provider) => {
  it('answers a cue with its fixed words and one request', async () => {
    seen.length = 0;
    const answer = await ask(provider, 'QA short');
    expect(answer.text).toBe('Short answer from the test model.');
    expect(answer.stop).toMatchObject({ reason: 'end_turn' });
    expect(seen.filter((line) => line.includes('QA short'))).toHaveLength(1);
  });

  it('calls the tool the tester names, with the input they typed', async () => {
    const answer = await ask(provider, 'QA tool save_note {"text":"hi"}', {
      tools: [
        {
          name: 'save_note',
          description: 'Save a note',
          inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
        },
      ],
    } as Partial<ChatRequest>);
    expect(answer.chunks).toContainEqual(
      expect.objectContaining({ type: 'tool-use-start', name: 'save_note' }),
    );
    const input = answer.chunks
      .map((chunk) => (chunk.type === 'tool-use-delta' ? chunk.deltaJson : ''))
      .join('');
    expect(JSON.parse(input)).toEqual({ text: 'hi' });
  });

  it('fails on purpose as a provider failure, not as an answer', async () => {
    const answer = await ask(provider, 'QA error');
    expect(answer.chunks).toContainEqual(expect.objectContaining({ type: 'error', code: '500' }));
    expect(answer.text).toBe('');
  });
});

it('gives sources through the Google adapter', async () => {
  const answer = await ask('google', 'QA search');
  expect(answer.text).toBe('The first page says yes. The second page says no.');
  expect(JSON.stringify(answer.chunks)).toContain('https://example.org/');
});

it('names a source whose address no app may open', async () => {
  const answer = await ask('google', 'QA badsource');
  const sent = JSON.stringify(answer.chunks);
  expect(sent).toContain('Unsafe Example');
  expect(safeExternalHref('https://example.com/')).toBe('https://example.com/');
  expect(safeExternalHref('javascript:alert(1)')).toBeNull();
});

describe('the safety check of made pictures', () => {
  const system = 'You screen requests. Reply: {"verdict":"allow"|"block","categories":[...]}.';

  it.each([
    ['a blue square', { verdict: 'allow', categories: [] }],
    ['QA blocked a real person', { verdict: 'block', categories: ['likeness'] }],
  ])('gives a verdict the app can read for "%s"', async (words, verdict) => {
    const { text } = await ask('google', words, { system } as Partial<ChatRequest>);
    expect(parseClassifierVerdict(text)).toMatchObject(verdict);
  });
});
