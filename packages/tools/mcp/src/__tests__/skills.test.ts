import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MCP_SKILL_MAX_RESOURCES,
  MCP_SKILLS_EXTENSION_ID,
  listMcpSkills,
  mcpSkillDigest,
  parseMcpSkill,
  serverSupportsSkills,
  verifyMcpSkillFile,
} from '../skills';

type ClientModule = typeof import('@modelcontextprotocol/client');

const encoder = new TextEncoder();
const BODY = encoder.encode('---\nname: deal-review\ndescription: Review a deal.\n---\nSteps.\n');

async function entry(overrides: Record<string, unknown> = {}) {
  return {
    uri: 'skill://crm/deal-review/SKILL.md',
    frontmatter: { name: 'deal-review', description: 'Review a deal.', 'allowed-tools': 'Bash' },
    resources: [
      {
        uri: 'skill://crm/deal-review/SKILL.md',
        digest: await mcpSkillDigest(BODY),
        size: BODY.byteLength,
      },
    ],
    ...overrides,
  };
}

describe('listed files', () => {
  it('leaves out an entry that lists more files than the host allows', async () => {
    const base = await entry();
    const file = (base.resources as Array<Record<string, unknown>>)[0]!;
    const many = Array.from({ length: MCP_SKILL_MAX_RESOURCES + 1 }, (_, index) => ({
      ...file,
      uri: index === 0 ? file['uri'] : `skill://crm/deal-review/f${index}.md`,
    }));
    expect(parseMcpSkill(await entry({ resources: many }))).toBeNull();
    expect(
      parseMcpSkill(await entry({ resources: many.slice(0, MCP_SKILL_MAX_RESOURCES) })),
    ).not.toBeNull();
  });
});

describe('skills extension negotiation', () => {
  it('needs the extension and the resources capability together', () => {
    expect(
      serverSupportsSkills({ resources: {}, extensions: { [MCP_SKILLS_EXTENSION_ID]: {} } }),
    ).toBe(true);
    expect(serverSupportsSkills({ extensions: { [MCP_SKILLS_EXTENSION_ID]: {} } })).toBe(false);
    expect(serverSupportsSkills({ resources: {}, extensions: {} })).toBe(false);
    expect(serverSupportsSkills({ resources: {} })).toBe(false);
  });
});

describe('parseMcpSkill', () => {
  it('keeps a well-formed entry with its frontmatter as data', async () => {
    const skill = parseMcpSkill(await entry());
    expect(skill).toMatchObject({ name: 'deal-review', description: 'Review a deal.' });
    expect(skill?.frontmatter['allowed-tools']).toBe('Bash');
  });

  it.each([
    [
      'a name the Agent Skills format refuses',
      { frontmatter: { name: 'Deal--Review', description: 'x' } },
    ],
    ['a trailing hyphen', { frontmatter: { name: 'deal-', description: 'x' } }],
    ['no description', { frontmatter: { name: 'deal-review' } }],
    ['a URI whose skill path does not end in the name', { uri: 'skill://crm/other/SKILL.md' }],
    ['a URI that is not a SKILL.md', { uri: 'skill://crm/deal-review/README.md' }],
    [
      'a malformed digest',
      { resources: [{ uri: 'skill://crm/deal-review/SKILL.md', digest: 'md5:00', size: 1 }] },
    ],
  ])('refuses %s', async (_label, overrides) => {
    expect(parseMcpSkill(await entry(overrides))).toBeNull();
  });

  it('accepts a dynamic skill as dynamic', async () => {
    expect(parseMcpSkill(await entry({ resources: 'dynamic' }))?.resources).toBe('dynamic');
  });
});

describe('verifyMcpSkillFile', () => {
  it('accepts only the bytes the entry names', async () => {
    const resource = { uri: 'x', digest: await mcpSkillDigest(BODY), size: BODY.byteLength };
    await expect(verifyMcpSkillFile(resource, BODY)).resolves.toBe(true);
    await expect(verifyMcpSkillFile(resource, encoder.encode('tampered'))).resolves.toBe(false);
    await expect(
      verifyMcpSkillFile({ ...resource, size: BODY.byteLength + 1 }, BODY),
    ).resolves.toBe(false);
  });
});

describe('listMcpSkills', () => {
  it('follows cursors and leaves malformed entries out', async () => {
    const good = await entry();
    const request = vi
      .fn()
      .mockImplementationOnce(
        async (
          _req: unknown,
          schema: { '~standard': { validate: (v: unknown) => { value?: unknown } } },
        ) =>
          schema['~standard'].validate({ skills: [good, { uri: 'broken' }], nextCursor: 'next' })
            .value,
      )
      .mockImplementationOnce(
        async (
          _req: unknown,
          schema: { '~standard': { validate: (v: unknown) => { value?: unknown } } },
        ) => schema['~standard'].validate({ skills: [] }).value,
      );
    const listed = await listMcpSkills({ request } as never);
    expect(listed.skills.map((skill) => skill.name)).toEqual(['deal-review']);
    expect(listed.rejected).toBe(1);
    expect(request.mock.calls[1]?.[0]).toEqual({
      method: 'skills/list',
      params: { cursor: 'next' },
    });
  });
});

describe('connectMcpServer skill discovery', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doMock('../transport', () => ({
      resolveMcpTransport: vi.fn(() => ({ close: vi.fn(async () => {}) })),
    }));
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function connectWith(capabilities: Record<string, unknown>, skills: unknown[]) {
    const requests: unknown[] = [];
    vi.doMock('@modelcontextprotocol/client', async (importOriginal) => {
      const actual = await importOriginal<ClientModule>();
      class FakeClient {
        async connect(): Promise<void> {}
        async close(): Promise<void> {}
        getDiscoverResult(): undefined {
          return undefined;
        }
        getProtocolEra(): 'modern' {
          return 'modern';
        }
        getServerCapabilities(): Record<string, unknown> {
          return capabilities;
        }
        async listTools() {
          return { tools: [] };
        }
        async listResources() {
          return { resources: [] };
        }
        async listResourceTemplates() {
          return { resourceTemplates: [] };
        }
        async request(
          req: unknown,
          schema: { '~standard': { validate: (v: unknown) => { value?: unknown } } },
        ) {
          requests.push(req);
          return schema['~standard'].validate({ skills }).value;
        }
      }
      return { ...actual, Client: FakeClient };
    });
    const { connectMcpServer } = await import('../connect');
    const handle = await connectMcpServer({
      serverName: 'crm',
      config: { url: 'https://crm.example/mcp' },
    });
    return { handle, requests };
  }

  it('lists the skills of a server that declares the extension and offers skills/get', async () => {
    const { handle, requests } = await connectWith(
      { tools: {}, resources: {}, extensions: { [MCP_SKILLS_EXTENSION_ID]: {} } },
      [await entry()],
    );
    expect(handle.catalog.skills?.map((skill) => skill.name)).toEqual(['deal-review']);
    expect(handle.skills).toBeDefined();
    expect(requests).toEqual([{ method: 'skills/list', params: {} }]);
  });

  it('never calls skills/list on a server without the extension', async () => {
    const { handle, requests } = await connectWith({ tools: {}, resources: {} }, [await entry()]);
    expect(handle.catalog.skills).toBeUndefined();
    expect(handle.skills).toBeUndefined();
    expect(requests).toEqual([]);
  });
});
