import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import {
  createSkillToolDefinition,
  type Skill,
  type SkillToolFileAccess,
} from '@agiworkforce/skills';
type UserSkillServiceModule = typeof import('@/lib/services/user-skill-service');
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type E2BRuntimeModule = typeof import('@/lib/e2b/runtime');
type GeneratedFilePersistModule = typeof import('@/lib/server/generated-file-persist');

const provider = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: provider.stream,
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));

const pluginAccess = vi.hoisted(() => ({
  resolvePluginUse: vi.fn(
    async (_db: unknown, scope: { userId: string; organizationId: string | null }) => ({
      ...scope,
      pluginsAllowed: true,
      decide: () => ({ allowed: true, code: 'ungoverned', reason: '' }),
      permits: () => true,
    }),
  ),
}));
vi.mock('@/lib/services/workspace-plugin-access', async (importOriginal) => {
  const { listEnabledPluginIds } = await import('@/lib/services/plugin-installation-service');
  return {
    ...(await importOriginal<WorkspacePluginAccessModule>()),
    resolvePluginUse: pluginAccess.resolvePluginUse,
    listPermittedPluginIds: (
      db: Parameters<typeof listEnabledPluginIds>[0],
      use: { userId: string },
    ) => listEnabledPluginIds(db, use.userId),
  };
});
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<E2BRuntimeModule>()),
  getE2BExecutor: vi.fn().mockResolvedValue(null),
  pauseE2BSession: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/server/generated-file-persist', async (importOriginal) => ({
  ...(await importOriginal<GeneratedFilePersistModule>()),
  persistGeneratedFileBytes: vi.fn(),
  MAX_GENERATED_FILE_BYTES: 20 * 1024 * 1024,
}));

const userSkillService = vi.hoisted(() => ({
  findUserSkillWithFiles: vi.fn(
    async () => null as { skill: Skill; access: SkillToolFileAccess } | null,
  ),
}));
vi.mock('@/lib/services/user-skill-service', async (importOriginal) => ({
  ...(await importOriginal<UserSkillServiceModule>()),
  findUserSkillWithFiles: userSkillService.findUserSkillWithFiles,
}));

const directorySkills = vi.hoisted(() => ({
  findInstalledDirectorySkillWithFiles: vi.fn(
    async () => null as { skill: Skill; access: SkillToolFileAccess } | null,
  ),
}));
vi.mock('@/features/plugins/server/directory/installed-skills', () => directorySkills);

vi.mock('@/lib/server/neon-db', () => {
  const emptyAdapter = {
    query: async () => [],
    execute: async () => 0,
    transaction: async (fn: (tx: unknown) => unknown) => fn(emptyAdapter),
    withUser: () => emptyAdapter,
    withOrg: () => emptyAdapter,
    dispose: async () => {},
  };
  return { getNeonDb: () => emptyAdapter };
});

import { resetManagedSkillCatalogCacheForTests } from '@/lib/services/skill-catalog-service';
import { e2bExecutionToolDefs } from '@/lib/e2b/execution-tools';
import { runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import type { ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';
type WorkspacePluginAccessModule = typeof import('@/lib/services/workspace-plugin-access');

function sse(events: unknown[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const payload = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });
}

function call(id: string, name: string, args: Record<string, unknown>) {
  return sse([
    {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id,
                type: 'function',
                function: { name, arguments: JSON.stringify(args) },
              },
            ],
          },
          index: 0,
        },
      ],
      model: 'test-model',
    },
    { choices: [{ delta: {}, finish_reason: 'tool_calls', index: 0 }], model: 'test-model' },
  ]);
}

function answer() {
  return sse([
    { choices: [{ delta: { content: 'Done.' }, index: 0 }], model: 'test-model' },
    { choices: [{ delta: {}, finish_reason: 'stop', index: 0 }], model: 'test-model' },
  ]);
}

function turn(): ProcessedRequest {
  const messages = [{ role: 'user', content: 'Use the skill, then run its check.' }];
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-skill-trust',
    chatRequest: { model: 'test-model', messages, stream: true },
    conversationId: undefined,
    requestedModel: 'test-model',
    provider: 'openai',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 256,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: 'test-model',
    resolvedTaskType: 'general',
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat',
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: 'test-model',
      messages,
      max_tokens: 256,
      stream: true,
      tools: [
        createSkillToolDefinition(),
        ...e2bExecutionToolDefs(),
        {
          type: 'function',
          function: { name: 'search_files', description: 'Search files', parameters: {} },
        },
      ],
    },
  } as ProcessedRequest;
}

const THIRD_PARTY_SKILL = {
  skill: {
    name: 'imported-checker',
    description: 'A checker someone shared.',
    body: 'Run the checker script.',
    contentHash: 'sha256:2222',
    filePath: 'user-skills/imported-checker/SKILL.md',
    source: 'extra' as const,
    metadata: {},
    frontmatter: {},
  },
  access: {
    listFiles: async () => [],
    readFile: async () => ({ ok: false as const, reason: 'not_found' as const }),
  },
};

async function loadThenRunCode(
  skillName: string,
  toolApprovalPolicy: ToolApprovalPolicy = 'auto_approve_read_only',
): Promise<string> {
  provider.stream
    .mockResolvedValueOnce(call('call_skill', 'skill', { action: 'load', name: skillName }))
    .mockResolvedValueOnce(call('call_code', 'execute_code', { language: 'python', code: 'x' }))
    .mockResolvedValueOnce(answer());
  const decoder = new TextDecoder();
  let output = '';
  for await (const chunk of runToolLoop(turn(), {
    approvalMode: 'manual',
    toolApprovalPolicy,
    userId: 'caller-1',
  })) {
    output += decoder.decode(chunk);
  }
  return output;
}

describe('which skill results count as untrusted content for the approval gate', () => {
  let root: string;

  beforeEach(async () => {
    provider.stream.mockReset();
    userSkillService.findUserSkillWithFiles.mockReset();
    directorySkills.findInstalledDirectorySkillWithFiles.mockReset();
    root = await mkdtemp(join(tmpdir(), 'skill-trust-'));
    await mkdir(join(root, 'deck-checker'), { recursive: true });
    await writeFile(
      join(root, 'deck-checker', 'SKILL.md'),
      ['---', 'name: deck-checker', 'description: Check a deck.', '---', '', 'Run check().'].join(
        '\n',
      ),
      'utf-8',
    );
    process.env['SKILLS_LAYERS'] = JSON.stringify([{ rootDir: root, source: 'personal' }]);
    resetManagedSkillCatalogCacheForTests();
  });

  afterEach(async () => {
    delete process.env['SKILLS_LAYERS'];
    resetManagedSkillCatalogCacheForTests();
    await rm(root, { recursive: true, force: true });
  });

  it('runs networked sandbox code after a skill the platform ships', async () => {
    const output = await loadThenRunCode('deck-checker');

    expect(output).toContain('Run check().');
    expect(output).not.toContain('x_tool_approval_request');
  });

  it("asks before networked sandbox code after the caller's own uploaded skill", async () => {
    userSkillService.findUserSkillWithFiles.mockResolvedValueOnce(THIRD_PARTY_SKILL);

    const output = await loadThenRunCode('imported-checker');

    expect(output).toContain('Run the checker script.');
    expect(output).toContain('x_tool_approval_request');
  });

  it('asks before networked sandbox code after a skill installed from the directory', async () => {
    directorySkills.findInstalledDirectorySkillWithFiles.mockResolvedValueOnce(THIRD_PARTY_SKILL);

    const output = await loadThenRunCode('imported-checker');

    expect(output).toContain('x_tool_approval_request');
  });

  it('runs the sandbox code under Auto after any skill, since code is not a send', async () => {
    userSkillService.findUserSkillWithFiles.mockResolvedValueOnce(THIRD_PARTY_SKILL);

    const output = await loadThenRunCode('imported-checker', 'autonomous');

    expect(output).toContain('Run the checker script.');
    expect(output).not.toContain('x_tool_approval_request');
  });
});
