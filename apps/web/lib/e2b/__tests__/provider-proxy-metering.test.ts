import { describe, expect, it, vi } from 'vitest';

vi.mock('@agiworkforce/types', () => ({
  normalizeModelId: (model: string) => (model === 'alias-model' ? 'canonical-model' : null),
  resolveMaxOutputTokens: () => 4096,
  getModelMetadataById: (model: string) =>
    model === 'windowed-model' ? { contextWindow: 200_000 } : null,
}));

import {
  parseProviderProxyMeteredRequest,
  ProviderProxyRequestShapeError,
} from '@/lib/e2b/provider-proxy-metering';

describe('provider-proxy metered request parsing', () => {
  it('canonicalises the model the harness names', () => {
    const parsed = parseProviderProxyMeteredRequest(
      'anthropic_messages',
      JSON.stringify({ model: 'alias-model', messages: [] }),
    );
    expect(parsed.model).toBe('canonical-model');
    expect(parsed.requestedModel).toBe('alias-model');
  });

  it('keeps a provider-native id the catalogue does not canonicalise', () => {
    const parsed = parseProviderProxyMeteredRequest(
      'anthropic_messages',
      JSON.stringify({ model: 'vendor-native-id', messages: [] }),
    );
    expect(parsed.model).toBe('vendor-native-id');
  });

  it('scales the prompt estimate with the material the request actually carries', () => {
    const short = parseProviderProxyMeteredRequest(
      'anthropic_messages',
      JSON.stringify({ model: 'm', messages: [{ role: 'user', content: 'hi' }] }),
    );
    const long = parseProviderProxyMeteredRequest(
      'anthropic_messages',
      JSON.stringify({
        model: 'm',
        messages: [{ role: 'user', content: 'x'.repeat(4000) }],
      }),
    );
    expect(long.estimatedPromptTokens).toBeGreaterThan(short.estimatedPromptTokens + 900);
  });

  it('reads the declared output ceiling per endpoint and falls back to the model default', () => {
    const anthropic = parseProviderProxyMeteredRequest(
      'anthropic_messages',
      JSON.stringify({ model: 'm', max_tokens: 100 }),
    );
    const responses = parseProviderProxyMeteredRequest(
      'openai_responses',
      JSON.stringify({ model: 'm', max_output_tokens: 200 }),
    );
    const chat = parseProviderProxyMeteredRequest(
      'openai_chat_completions',
      JSON.stringify({ model: 'm', max_completion_tokens: 300 }),
    );
    const legacyChat = parseProviderProxyMeteredRequest(
      'openai_chat_completions',
      JSON.stringify({ model: 'm', max_tokens: 400 }),
    );
    const undeclared = parseProviderProxyMeteredRequest(
      'anthropic_messages',
      JSON.stringify({ model: 'm' }),
    );

    expect(anthropic.estimatedCompletionTokens).toBe(100);
    expect(responses.estimatedCompletionTokens).toBe(200);
    expect(chat.estimatedCompletionTokens).toBe(300);
    expect(legacyChat.estimatedCompletionTokens).toBe(400);
    expect(undeclared.estimatedCompletionTokens).toBe(4096);
  });

  it('charges an embeddings call for no output tokens', () => {
    const parsed = parseProviderProxyMeteredRequest(
      'openai_embeddings',
      JSON.stringify({ model: 'm', input: 'text' }),
    );
    expect(parsed.estimatedCompletionTokens).toBe(0);
  });

  it('opts a streamed chat completion into usage without disturbing any other body', () => {
    const streamed = parseProviderProxyMeteredRequest(
      'openai_chat_completions',
      JSON.stringify({ model: 'm', stream: true, stream_options: { other: 1 } }),
    );
    expect(JSON.parse(streamed.forwardBody)).toMatchObject({
      stream_options: { other: 1, include_usage: true },
    });

    const raw = JSON.stringify({ model: 'm', stream: false });
    expect(parseProviderProxyMeteredRequest('openai_chat_completions', raw).forwardBody).toBe(raw);
    const responsesRaw = JSON.stringify({ model: 'm', stream: true });
    expect(parseProviderProxyMeteredRequest('openai_responses', responsesRaw).forwardBody).toBe(
      responsesRaw,
    );
  });

  it('refuses a body it cannot price', () => {
    for (const body of ['not json', '[]', JSON.stringify({ messages: [] })]) {
      expect(() => parseProviderProxyMeteredRequest('anthropic_messages', body)).toThrow(
        ProviderProxyRequestShapeError,
      );
    }
    expect(() =>
      parseProviderProxyMeteredRequest('anthropic_messages', JSON.stringify({ model: '  ' })),
    ).toThrow(/names no model/);
  });
});

function shapeError(
  endpoint: Parameters<typeof parseProviderProxyMeteredRequest>[0],
  body: unknown,
) {
  try {
    parseProviderProxyMeteredRequest(endpoint, JSON.stringify(body));
  } catch (err) {
    if (err instanceof ProviderProxyRequestShapeError) return err.code;
    throw err;
  }
  return null;
}

describe('provider-proxy request shapes the ledger cannot price', () => {
  it('refuses a fast-mode Anthropic call before anything is reserved', () => {
    expect(shapeError('anthropic_messages', { model: 'm', speed: 'fast' })).toBe(
      'fast_mode_unavailable',
    );
    expect(shapeError('anthropic_messages', { model: 'm', speed: 'standard' })).toBeNull();
  });

  it('refuses more than one chat completion per call', () => {
    expect(shapeError('openai_chat_completions', { model: 'm', n: 2 })).toBe(
      'provider_proxy_multiple_choices_unsupported',
    );
    expect(shapeError('openai_chat_completions', { model: 'm', n: 1 })).toBeNull();
    expect(shapeError('openai_chat_completions', { model: 'm', web_search_options: {} })).toBe(
      'provider_proxy_tool_unmetered',
    );
  });

  it('refuses a background response, which runs after the call returns', () => {
    expect(shapeError('openai_responses', { model: 'm', background: true })).toBe(
      'provider_proxy_background_unsupported',
    );
    expect(shapeError('openai_responses', { model: 'm', background: false })).toBeNull();
  });

  it('refuses Anthropic hosted tools it cannot price, and MCP servers, but admits client and search tools', () => {
    for (const type of ['code_execution_20250825', 'web_fetch_20250910', 'advisor_20260301']) {
      expect(shapeError('anthropic_messages', { model: 'm', tools: [{ type, name: 'x' }] })).toBe(
        'provider_proxy_tool_unmetered',
      );
    }
    expect(
      shapeError('anthropic_messages', {
        model: 'm',
        mcp_servers: [{ type: 'url', url: 'https://example.test', name: 'x' }],
      }),
    ).toBe('provider_proxy_mcp_servers_unsupported');
    expect(
      shapeError('anthropic_messages', {
        model: 'm',
        context_management: { edits: [] },
        tools: [
          { name: 'Bash', input_schema: { type: 'object' }, defer_loading: true, strict: true },
          { type: 'custom', name: 'Read', input_schema: { type: 'object' } },
          { type: 'bash_20250124', name: 'bash' },
          { type: 'web_search_20260209', name: 'web_search', max_uses: 8 },
        ],
      }),
    ).toBeNull();
  });

  it('refuses OpenAI hosted tools it cannot price but admits the client tools a coding agent sends', () => {
    for (const tool of [
      { type: 'code_interpreter', container: { type: 'auto' } },
      { type: 'image_generation' },
      { type: 'file_search', vector_store_ids: ['vs_1'] },
      { type: 'mcp', server_label: 'x', server_url: 'https://example.test' },
      { type: 'shell', environment: { type: 'container_auto' } },
      { type: 'shell' },
    ]) {
      expect(shapeError('openai_responses', { model: 'm', tools: [tool] })).toBe(
        'provider_proxy_tool_unmetered',
      );
    }
    expect(
      shapeError('openai_responses', {
        model: 'm',
        tools: [
          { type: 'function', name: 'shell', parameters: {} },
          { type: 'custom', name: 'apply_patch' },
          { type: 'namespace', name: 'functions', tools: [] },
          { type: 'local_shell' },
          { type: 'shell', environment: { type: 'local' } },
          { type: 'tool_search', execution: 'sync', parameters: {} },
          { type: 'web_search', external_web_access: false },
        ],
      }),
    ).toBeNull();
  });

  it('serves a priced-differently OpenAI service tier on the standard tier instead of refusing it', () => {
    const priority = parseProviderProxyMeteredRequest(
      'openai_responses',
      JSON.stringify({ model: 'm', service_tier: 'priority' }),
    );
    expect(JSON.parse(priority.forwardBody)).toMatchObject({ service_tier: 'default' });
    const flex = parseProviderProxyMeteredRequest(
      'openai_chat_completions',
      JSON.stringify({ model: 'm', service_tier: 'flex' }),
    );
    expect(JSON.parse(flex.forwardBody)).toMatchObject({ service_tier: 'default' });
    const auto = JSON.stringify({ model: 'm', service_tier: 'auto' });
    expect(parseProviderProxyMeteredRequest('openai_responses', auto).forwardBody).toBe(auto);
  });

  it('holds for the searches a search tool may run', () => {
    expect(
      parseProviderProxyMeteredRequest(
        'anthropic_messages',
        JSON.stringify({
          model: 'm',
          tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 8 }],
        }),
      ).reservedWebSearches,
    ).toBe(8);
    expect(
      parseProviderProxyMeteredRequest(
        'openai_responses',
        JSON.stringify({ model: 'm', tools: [{ type: 'web_search' }] }),
      ).reservedWebSearches,
    ).toBe(1);
    expect(
      parseProviderProxyMeteredRequest('openai_responses', JSON.stringify({ model: 'm' }))
        .reservedWebSearches,
    ).toBe(0);
  });
});

describe('provider-proxy context loaded by reference', () => {
  it('holds a call that continues a stored response for the whole context window', () => {
    const parsed = parseProviderProxyMeteredRequest(
      'openai_responses',
      JSON.stringify({ model: 'windowed-model', previous_response_id: 'resp_1', input: 'hi' }),
    );
    expect(parsed.estimatedPromptTokens).toBe(200_000);
  });

  it('holds a reference into a model with no declared window at the estimate ceiling', () => {
    const parsed = parseProviderProxyMeteredRequest(
      'openai_responses',
      JSON.stringify({ model: 'unknown-model', conversation: 'conv_1', input: 'hi' }),
    );
    expect(parsed.estimatedPromptTokens).toBe(1_000_000);
  });

  it('holds an Anthropic document fetched from a URL for the whole window, but not inline content', () => {
    const remote = parseProviderProxyMeteredRequest(
      'anthropic_messages',
      JSON.stringify({
        model: 'windowed-model',
        messages: [
          {
            role: 'user',
            content: [
              { type: 'document', source: { type: 'url', url: 'https://example.test/a.pdf' } },
            ],
          },
        ],
      }),
    );
    expect(remote.estimatedPromptTokens).toBe(200_000);

    const inline = parseProviderProxyMeteredRequest(
      'anthropic_messages',
      JSON.stringify({
        model: 'windowed-model',
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AA' } },
            ],
          },
        ],
      }),
    );
    expect(inline.estimatedPromptTokens).toBeLessThan(1_000);
  });
});

describe('provider-proxy forwards exactly the body it admitted', () => {
  it('forwards one copy of a repeated key, the copy admission read', () => {
    const cases: [Parameters<typeof parseProviderProxyMeteredRequest>[0], string, string][] = [
      ['anthropic_messages', '{"model":"m","speed":"fast","speed":"standard"}', '"fast"'],
      ['openai_chat_completions', '{"model":"m","n":8,"n":1}', '"n":8'],
      ['openai_responses', '{"model":"m","background":true,"background":false}', 'true'],
      [
        'openai_responses',
        '{"model":"m","tools":[{"type":"code_interpreter"}],"tools":[]}',
        'code_interpreter',
      ],
    ];
    for (const [endpoint, raw, dropped] of cases) {
      const parsed = parseProviderProxyMeteredRequest(endpoint, raw);
      expect(parsed.forwardBody).not.toContain(dropped);
      expect(parsed.forwardBody).toBe(JSON.stringify(JSON.parse(raw)));
    }
  });
});

describe('provider-proxy images loaded by reference', () => {
  it('holds an OpenAI image given by URL or file id for the whole window, but not an inline one', () => {
    const hold = (
      endpoint: Parameters<typeof parseProviderProxyMeteredRequest>[0],
      body: unknown,
    ) => parseProviderProxyMeteredRequest(endpoint, JSON.stringify(body)).estimatedPromptTokens;
    const responsesWith = (part: unknown) => ({
      model: 'windowed-model',
      input: [{ role: 'user', content: [part] }],
    });
    const chatWith = (part: unknown) => ({
      model: 'windowed-model',
      messages: [{ role: 'user', content: [part] }],
    });

    expect(
      hold(
        'openai_responses',
        responsesWith({ type: 'input_image', image_url: 'https://example.test/a.png' }),
      ),
    ).toBe(200_000);
    expect(
      hold('openai_responses', responsesWith({ type: 'input_image', file_id: 'file_1' })),
    ).toBe(200_000);
    expect(
      hold(
        'openai_chat_completions',
        chatWith({ type: 'image_url', image_url: { url: 'https://example.test/a.png' } }),
      ),
    ).toBe(200_000);
    expect(
      hold(
        'openai_responses',
        responsesWith({ type: 'input_image', image_url: 'data:image/png;base64,AA' }),
      ),
    ).toBeLessThan(1_000);
    expect(
      hold(
        'openai_chat_completions',
        chatWith({ type: 'image_url', image_url: { url: 'data:image/png;base64,AA' } }),
      ),
    ).toBeLessThan(1_000);
  });
});
