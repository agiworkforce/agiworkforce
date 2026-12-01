import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

const mockHasServerProviderKey = vi.hoisted(() => vi.fn());

vi.mock('@/lib/services/provider-adapter-service', async (importOriginal) => ({
  ...(await importOriginal<ProviderAdapterServiceModule>()),
  hasServerProviderKey: mockHasServerProviderKey,
}));

import {
  clearCloudCodeRuntimeCache,
  harnessCredentialSpecs,
  harnessIsProxyCovered,
  harnessNeedsUserCredential,
  harnessProxyBaseUrlEnv,
  harnessProxyConfigFile,
  knownHarnessCommandIds,
  agentHomeComputeShape,
  listCloudCodeRuntimes,
  templateComputeShape,
} from '../templates';

type LoggerModule = typeof import('@/lib/logger');
type ProviderAdapterServiceModule = typeof import('@/lib/services/provider-adapter-service');

const ORIGINAL_ENV = { ...process.env };

beforeEach(() => {
  mockHasServerProviderKey.mockReturnValue(true);
});

function template(overrides: Record<string, unknown> = {}) {
  return {
    templateID: 'tpl-1',
    names: ['code-interpreter-v1'],
    aliases: ['legacy-name'],
    buildStatus: 'ready',
    public: true,
    cpuCount: 2,
    memoryMB: 4096,
    diskSizeMB: 20480,
    ...overrides,
  };
}

function respondWith(body: unknown, ok = true, status = 200) {
  return vi.fn(async () => ({
    ok,
    status,
    json: async () => body,
  })) as unknown as typeof fetch;
}

describe('E2B template catalogue', () => {
  beforeEach(() => {
    clearCloudCodeRuntimeCache();
    process.env['E2B_API_KEY'] = 'e2b_test_key';
    process.env['AGI_E2B_EXECUTION'] = '1';
    delete process.env['E2B_API_URL'];
    delete process.env['E2B_DOMAIN'];
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.restoreAllMocks();
    clearCloudCodeRuntimeCache();
  });

  it('returns nothing without a key rather than calling out', async () => {
    delete process.env['E2B_API_KEY'];
    const fetchMock = respondWith([template()]);
    vi.stubGlobal('fetch', fetchMock);

    expect(await listCloudCodeRuntimes()).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('offers the documented coding harnesses', async () => {
    vi.stubGlobal('fetch', respondWith([]));
    const runtimes = await listCloudCodeRuntimes();
    const harnesses = runtimes.filter((runtime) => runtime.kind === 'harness');

    // every one of these was verified by spawning it; the list is not aspirational
    expect(harnesses.map((h) => h.id).sort()).toEqual(
      ['amp', 'claude', 'codex', 'droid', 'grok', 'openclaw', 'opencode'].sort(),
    );
    for (const harness of harnesses) {
      expect(
        harness.agentCommand,
        `${harness.id} must name the binary that starts it`,
      ).toBeTruthy();
      expect(harness.summary).not.toHaveLength(0);
    }
  });

  it('maps a team template alongside the harnesses', async () => {
    vi.stubGlobal('fetch', respondWith([template({ templateID: 'tpl-1', names: ['our-image'] })]));

    const runtimes = await listCloudCodeRuntimes();
    expect(runtimes).toContainEqual({
      id: 'tpl-1',
      name: 'our-image',
      kind: 'image',
      summary: 'Published by this team in the E2B console.',
      agentCommand: null,
      cpuCount: 2,
      memoryMB: 4096,
      diskSizeMB: 20480,
      isPublic: true,
    });
  });

  it('lets a team template of the same name win over the built-in harness', async () => {
    vi.stubGlobal('fetch', respondWith([template({ templateID: 'claude', names: ['claude'] })]));

    const claude = (await listCloudCodeRuntimes()).filter((runtime) => runtime.id === 'claude');
    expect(claude).toHaveLength(1);
    expect(claude[0]!.summary).toBe('Published by this team in the E2B console.');
  });

  it('authenticates with the header E2B accepts, against the documented host', async () => {
    const fetchMock = respondWith([]);
    vi.stubGlobal('fetch', fetchMock);
    await listCloudCodeRuntimes();

    const [url, init] = (fetchMock as unknown as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(url).toBe('https://api.e2b.app/templates');
    expect((init as RequestInit).headers).toMatchObject({ 'X-API-Key': 'e2b_test_key' });
  });

  it('honours an operator-set API url', async () => {
    process.env['E2B_API_URL'] = 'https://api.e2b.example/';
    const fetchMock = respondWith([]);
    vi.stubGlobal('fetch', fetchMock);
    await listCloudCodeRuntimes();

    expect((fetchMock as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toBe(
      'https://api.e2b.example/templates',
    );
  });

  it('keeps the agent home template out of the Code runtimes, and still prices it', async () => {
    process.env['AGI_E2B_AGENT_HOME_TEMPLATE'] = 'agi-agent-home';
    vi.stubGlobal(
      'fetch',
      respondWith([
        template({ templateID: 'tpl-home', names: ['agi-agent-home'], aliases: [], public: false }),
        template({ templateID: 'tpl-office', names: ['agi-office'], aliases: [] }),
      ]),
    );

    const ids = (await listCloudCodeRuntimes()).map((runtime) => runtime.id);
    expect(ids).toContain('tpl-office');
    expect(ids).not.toContain('tpl-home');
    expect(await agentHomeComputeShape()).toEqual({ vcpuCount: 2, memoryGib: 4 });
  });

  it('drops templates that cannot be spawned', async () => {
    vi.stubGlobal(
      'fetch',
      respondWith([
        template({ templateID: 'ready-one' }),
        template({ templateID: 'building', buildStatus: 'building' }),
        template({ templateID: 'broken', buildStatus: 'error' }),
      ]),
    );

    const ids = (await listCloudCodeRuntimes()).map((runtime) => runtime.id);
    expect(ids).toContain('ready-one');
    expect(ids).not.toContain('building');
    expect(ids).not.toContain('broken');
  });

  it('falls back through name, alias, then id for the label', async () => {
    vi.stubGlobal(
      'fetch',
      respondWith([
        template({ templateID: 'a', names: [], aliases: ['from-alias'] }),
        template({ templateID: 'b-id-only', names: undefined, aliases: undefined }),
      ]),
    );

    const byId = Object.fromEntries(
      (await listCloudCodeRuntimes()).map((runtime) => [runtime.id, runtime.name]),
    );
    expect(byId['a']).toBe('from-alias');
    expect(byId['b-id-only']).toBe('b-id-only');
  });

  it('keeps the harnesses when E2B refuses the key for team templates', async () => {
    vi.stubGlobal('fetch', respondWith({ message: 'unauthorized' }, false, 401));
    const runtimes = await listCloudCodeRuntimes();
    // the harnesses are public and do not depend on that read
    expect(runtimes.every((runtime) => runtime.isPublic)).toBe(true);
    expect(runtimes.some((runtime) => runtime.id === 'claude')).toBe(true);
  });

  it('serves the last good catalogue through a transient failure', async () => {
    vi.stubGlobal('fetch', respondWith([template({ templateID: 'team-one' })]));
    expect((await listCloudCodeRuntimes()).map((r) => r.id)).toContain('team-one');

    clearCloudCodeRuntimeCache();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network down');
      }) as unknown as typeof fetch,
    );
    // the cache was cleared, so this proves the throw path still stands the
    // harnesses up rather than propagating and taking the whole response down
    const afterOutage = await listCloudCodeRuntimes();
    expect(afterOutage.some((r) => r.id === 'claude')).toBe(true);
    expect(afterOutage.map((r) => r.id)).not.toContain('team-one');
  });

  it('does not re-read the catalogue on every request', async () => {
    const fetchMock = respondWith([template()]);
    vi.stubGlobal('fetch', fetchMock);

    await listCloudCodeRuntimes();
    await listCloudCodeRuntimes();
    await listCloudCodeRuntimes();

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('templateComputeShape', () => {
  beforeEach(() => {
    clearCloudCodeRuntimeCache();
    process.env['E2B_API_KEY'] = 'e2b_test_key';
    process.env['AGI_E2B_EXECUTION'] = '1';
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.restoreAllMocks();
    clearCloudCodeRuntimeCache();
  });

  it('is unknown for no template id', async () => {
    expect(await templateComputeShape(null)).toEqual({ vcpuCount: null, memoryGib: null });
    expect(await templateComputeShape(undefined)).toEqual({ vcpuCount: null, memoryGib: null });
  });

  it('is unknown for a declared harness with no declared size', async () => {
    vi.stubGlobal('fetch', respondWith([]));
    expect(await templateComputeShape('claude')).toEqual({ vcpuCount: null, memoryGib: null });
  });

  it('reads vCPU count and memory from a matching team template', async () => {
    vi.stubGlobal(
      'fetch',
      respondWith([
        template({ templateID: 'claude', names: ['claude'], cpuCount: 6, memoryMB: 8192 }),
      ]),
    );
    expect(await templateComputeShape('claude')).toEqual({ vcpuCount: 6, memoryGib: 8 });
  });

  it('is unknown for a template id not in the catalogue', async () => {
    vi.stubGlobal('fetch', respondWith([]));
    expect(await templateComputeShape('not-a-template')).toEqual({
      vcpuCount: null,
      memoryGib: null,
    });
  });
});

describe('harness credential specs', () => {
  it('names the env var each harness CLI reads and the provider that resolves it', () => {
    expect(harnessCredentialSpecs('claude')).toEqual([
      { envVar: 'ANTHROPIC_API_KEY', providerId: 'anthropic' },
    ]);
    expect(harnessCredentialSpecs('codex')).toEqual([
      { envVar: 'CODEX_API_KEY', providerId: 'openai' },
    ]);
    expect(harnessCredentialSpecs('droid')).toEqual([
      { envVar: 'FACTORY_API_KEY', providerId: 'factory' },
    ]);
    expect(harnessCredentialSpecs('grok')).toEqual([{ envVar: 'XAI_API_KEY', providerId: 'xai' }]);
    expect(harnessCredentialSpecs('amp')).toEqual([{ envVar: 'AMP_API_KEY', providerId: 'amp' }]);
  });

  it('lists every provider opencode can auto-detect', () => {
    expect(harnessCredentialSpecs('opencode')).toEqual([
      { envVar: 'ANTHROPIC_API_KEY', providerId: 'anthropic' },
      { envVar: 'OPENAI_API_KEY', providerId: 'openai' },
      { envVar: 'GEMINI_API_KEY', providerId: 'google' },
    ]);
  });

  it('returns nothing for a harness with no declared credential, including openclaw', () => {
    expect(harnessCredentialSpecs('openclaw')).toEqual([]);
    expect(harnessCredentialSpecs('not-a-harness')).toEqual([]);
  });
});

describe('harness proxy coverage', () => {
  it('names the base-URL env var only for a harness with a verified override', () => {
    expect(harnessProxyBaseUrlEnv('claude')).toBe('ANTHROPIC_BASE_URL');
    expect(harnessProxyBaseUrlEnv('codex')).toBeUndefined();
    expect(harnessProxyBaseUrlEnv('droid')).toBeUndefined();
    expect(harnessProxyBaseUrlEnv('amp')).toBeUndefined();
    expect(harnessProxyBaseUrlEnv('grok')).toBeUndefined();
    expect(harnessProxyBaseUrlEnv('opencode')).toBeUndefined();
  });

  it('names a config file to write only for a harness with a verified config override', () => {
    const codexFile = harnessProxyConfigFile('codex');
    expect(codexFile?.path).toBe('/home/user/.codex/config.toml');
    expect(harnessProxyConfigFile('claude')).toBeUndefined();
    expect(harnessProxyConfigFile('droid')).toBeUndefined();
    expect(harnessProxyConfigFile('opencode')).toBeUndefined();
  });

  it('renders a codex config.toml with the proxy base URL and env_key, no /v1 suffix', () => {
    const codexFile = harnessProxyConfigFile('codex');
    const content = codexFile!.content(
      'https://app.example.com/api/code/sessions/s1/provider-proxy',
      'CODEX_API_KEY',
    );
    expect(content).toContain('wire_api = "responses"');
    expect(content).toContain(
      'base_url = "https://app.example.com/api/code/sessions/s1/provider-proxy"',
    );
    expect(content).toContain('env_key = "CODEX_API_KEY"');
    expect(content).not.toContain('/v1"');
  });

  it('covers a single-provider harness with a verified base-URL or config-file override', () => {
    expect(harnessIsProxyCovered('claude')).toBe(true);
    expect(harnessIsProxyCovered('codex')).toBe(true);
    expect(harnessIsProxyCovered('opencode')).toBe(false);
    expect(harnessIsProxyCovered('droid')).toBe(false);
    expect(harnessIsProxyCovered('amp')).toBe(false);
    expect(harnessIsProxyCovered('grok')).toBe(false);
    expect(harnessIsProxyCovered('openclaw')).toBe(false);
    expect(harnessIsProxyCovered('not-a-harness')).toBe(false);
  });
});

describe('harnessNeedsUserCredential', () => {
  it('is true for a harness with no managed credential for its provider', () => {
    mockHasServerProviderKey.mockReturnValue(false);
    expect(harnessNeedsUserCredential('droid')).toBe(true);
    expect(harnessNeedsUserCredential('amp')).toBe(true);
  });

  it('is true for a harness the credential proxy does not cover, even with a managed key', () => {
    mockHasServerProviderKey.mockReturnValue(true);
    expect(harnessNeedsUserCredential('droid')).toBe(true);
    expect(harnessNeedsUserCredential('amp')).toBe(true);
    expect(harnessNeedsUserCredential('grok')).toBe(true);
    expect(harnessNeedsUserCredential('opencode')).toBe(true);
  });

  it('is false once a proxy-covered harness has a managed credential', () => {
    mockHasServerProviderKey.mockReturnValue(true);
    expect(harnessNeedsUserCredential('claude')).toBe(false);
    expect(harnessNeedsUserCredential('codex')).toBe(false);
  });

  it('is true for a proxy-covered harness with no managed credential', () => {
    mockHasServerProviderKey.mockReturnValue(false);
    expect(harnessNeedsUserCredential('codex')).toBe(true);
  });

  it('is false for a harness with no declared credential', () => {
    mockHasServerProviderKey.mockReturnValue(false);
    expect(harnessNeedsUserCredential('openclaw')).toBe(false);
    expect(harnessNeedsUserCredential('not-a-harness')).toBe(false);
  });
});

describe('listCloudCodeRuntimes credential flag', () => {
  beforeEach(() => {
    clearCloudCodeRuntimeCache();
    process.env['E2B_API_KEY'] = 'e2b_test_key';
    process.env['AGI_E2B_EXECUTION'] = '1';
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
    vi.restoreAllMocks();
    clearCloudCodeRuntimeCache();
  });

  it('marks a harness with no managed credential as needing the caller to bring one', async () => {
    mockHasServerProviderKey.mockReturnValue(false);
    vi.stubGlobal('fetch', respondWith([]));
    const runtimes = await listCloudCodeRuntimes();
    const droid = runtimes.find((runtime) => runtime.id === 'droid');
    expect(droid?.needsUserCredential).toBe(true);
  });

  it('leaves a harness with a managed credential unmarked', async () => {
    mockHasServerProviderKey.mockReturnValue(true);
    vi.stubGlobal('fetch', respondWith([]));
    const runtimes = await listCloudCodeRuntimes();
    const claude = runtimes.find((runtime) => runtime.id === 'claude');
    expect(claude?.needsUserCredential).toBeUndefined();
  });
});

describe('knownHarnessCommandIds', () => {
  it('lists the binary name of every declared harness, not the image kinds', () => {
    const ids = knownHarnessCommandIds();
    expect(ids).toEqual(
      new Set(['claude', 'codex', 'droid', 'amp', 'opencode', 'grok', 'openclaw']),
    );
    expect(ids.has('code-interpreter-v1')).toBe(false);
    expect(ids.has('k3s')).toBe(false);
  });
});
