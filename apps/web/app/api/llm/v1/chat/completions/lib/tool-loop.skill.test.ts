import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { parseAgentEventDelta } from '@agiworkforce/cloud-contracts';
import {
  createSkillToolDefinition,
  formatAutoLoadedSkill,
  formatSkillsForToolPrompt,
  type Skill,
  type SkillToolFileAccess,
} from '@agiworkforce/skills';
type ScanModule0 = typeof import('@/lib/services/user-skill-service');

const provider = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock('./tool-loop-anthropic', () => ({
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
vi.mock('@/lib/e2b/runtime', () => ({
  getE2BExecutor: vi.fn().mockResolvedValue(null),
  pauseE2BSession: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/lib/server/generated-file-persist', () => ({
  persistGeneratedFileBytes: vi.fn(),
  MAX_GENERATED_FILE_BYTES: 20 * 1024 * 1024,
}));

const userSkillService = vi.hoisted(() => ({
  findUserSkillWithFiles: vi.fn(
    async () => null as { skill: Skill; access: SkillToolFileAccess } | null,
  ),
}));
vi.mock('@/lib/services/user-skill-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  findUserSkillWithFiles: userSkillService.findUserSkillWithFiles,
}));

const directorySkills = vi.hoisted(() => ({
  findInstalledDirectorySkillWithFiles: vi.fn(
    async () => null as { skill: Skill; access: SkillToolFileAccess } | null,
  ),
}));
vi.mock('@/features/plugins/server/directory/installed-skills', () => directorySkills);

const neonAdapter = vi.hoisted(() => ({ query: vi.fn(async (_sql: string) => [] as unknown[]) }));
vi.mock('@/lib/server/neon-db', () => {
  const emptyAdapter = {
    query: neonAdapter.query,
    execute: async () => 0,
    transaction: async (fn: (tx: unknown) => unknown) => fn(emptyAdapter),
    withUser: () => emptyAdapter,
    withOrg: () => emptyAdapter,
    dispose: async () => {},
  };
  return { getNeonDb: () => emptyAdapter };
});

import { resetManagedSkillCatalogCacheForTests } from '@/lib/services/skill-catalog-service';
import { resolveToolRetrySafety, runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';
type WorkspacePluginAccessModule = typeof import('@/lib/services/workspace-plugin-access');

function sseStream(events: unknown[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const payload = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('');
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    },
  });
}

function toolCallStream(name: string): ReadableStream<Uint8Array> {
  return sseStream([
    {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: 'call_skill_1',
                type: 'function',
                function: {
                  name: 'skill',
                  arguments: JSON.stringify({ action: 'load', name }),
                },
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

function finalAnswerStream(text: string): ReadableStream<Uint8Array> {
  return sseStream([
    { choices: [{ delta: { content: text }, index: 0 }], model: 'test-model' },
    { choices: [{ delta: {}, finish_reason: 'stop', index: 0 }], model: 'test-model' },
  ]);
}

function makeSkill(root: string): Skill {
  return {
    name: 'design-review',
    description: 'Review UI for release polish.',
    body: 'Inspect the rendered interface and cite concrete defects.',
    contentHash: `sha256:${'0'.repeat(64)}`,
    filePath: join(root, 'design-review', 'SKILL.md'),
    source: 'personal',
    metadata: {},
    frontmatter: {},
  };
}

function makeProcessed(root: string, offerSkill = true): ProcessedRequest {
  const skill = makeSkill(root);
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-skill',
    chatRequest: {
      model: 'test-model',
      messages: [{ role: 'user', content: 'Review this UI.' }],
      ...(offerSkill ? { skill_name: 'design-review' } : {}),
      stream: true,
    },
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
      messages: offerSkill
        ? [
            {
              role: 'system',
              content: formatSkillsForToolPrompt([skill], { selectedSkillName: skill.name }),
            },
            { role: 'user', content: 'Review this UI.' },
          ]
        : [{ role: 'user', content: 'Review this UI.' }],
      max_tokens: 256,
      stream: true,
      tools: offerSkill ? [createSkillToolDefinition()] : undefined,
      tool_choice: offerSkill ? { type: 'function', function: { name: 'skill' } } : undefined,
    },
  } as ProcessedRequest;
}

async function collect(generator: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let output = '';
  for await (const chunk of generator) output += decoder.decode(chunk);
  return output;
}

function activityEvents(output: string) {
  return output
    .split('\n')
    .filter((line) => line.startsWith('data: {'))
    .flatMap((line) => {
      const payload = JSON.parse(line.slice('data: '.length)) as {
        choices?: Array<{ delta?: { x_agent_event?: unknown } }>;
      };
      const event = parseAgentEventDelta(payload.choices?.[0]?.delta?.x_agent_event);
      return event ? [event.event] : [];
    });
}

describe('managed Cloud Skill tool loop', () => {
  let root: string;

  beforeEach(async () => {
    provider.stream.mockReset();
    userSkillService.findUserSkillWithFiles.mockReset();
    neonAdapter.query.mockReset();
    neonAdapter.query.mockResolvedValue([]);
    root = await mkdtemp(join(tmpdir(), 'cloud-skill-loop-'));
    const directory = join(root, 'design-review');
    await mkdir(directory, { recursive: true });
    await writeFile(
      join(directory, 'SKILL.md'),
      [
        '---',
        'name: design-review',
        'description: Review UI for release polish.',
        '---',
        '',
        'Inspect the rendered interface and cite concrete defects.',
      ].join('\n'),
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

  it('loads the real body only after a model call and emits genuine running/completed activity', async () => {
    const providerRequests: ProcessedRequest['llmRequest'][] = [];
    provider.stream
      .mockImplementationOnce((...args: unknown[]) => {
        providerRequests.push(
          JSON.parse(JSON.stringify(args[2])) as ProcessedRequest['llmRequest'],
        );
        return Promise.resolve(toolCallStream('design-review'));
      })
      .mockImplementationOnce((...args: unknown[]) => {
        providerRequests.push(
          JSON.parse(JSON.stringify(args[2])) as ProcessedRequest['llmRequest'],
        );
        return Promise.resolve(finalAnswerStream('I used the selected review guidance.'));
      });

    const output = await collect(runToolLoop(makeProcessed(root), { approvalMode: 'auto' }));

    expect(provider.stream).toHaveBeenCalledTimes(2);
    const firstRequest = providerRequests[0];
    expect(JSON.stringify(firstRequest)).not.toContain('Inspect the rendered interface');
    expect(JSON.stringify(firstRequest)).not.toContain(root);
    expect(firstRequest?.tool_choice).toEqual({
      type: 'function',
      function: { name: 'skill' },
    });

    const secondRequest = providerRequests[1]!;
    expect(secondRequest.tool_choice).toBe('auto');
    const toolResult = secondRequest.messages.find((message) => message.role === 'tool');
    expect(toolResult).toMatchObject({ role: 'tool', tool_call_id: 'call_skill_1' });
    expect(toolResult?.content).toContain('<skill_result untrusted="true"');
    expect(toolResult?.content).toContain('Inspect the rendered interface');
    expect(toolResult?.content).not.toContain(root);

    expect(output).toContain('"name":"skill"');
    expect(output).toContain('"status_phrase":"Loading skill design-review"');
    expect(output).toContain('"status":"completed"');
    expect(output).toContain('I used the selected review guidance.');

    expect(activityEvents(output)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'tool-execution-start',
          name: 'skill',
          category: 'skill',
          summary: 'Loading skill design-review',
        }),
        expect.objectContaining({
          type: 'tool-execution-end',
          name: 'skill',
          isError: false,
        }),
      ]),
    );
    expect(resolveToolRetrySafety('skill')).toBe('safe');
  });

  it('does not fabricate reading activity when the model never calls the tool', async () => {
    provider.stream.mockResolvedValueOnce(finalAnswerStream('No skill was needed.'));

    const output = await collect(runToolLoop(makeProcessed(root), { approvalMode: 'auto' }));

    expect(output).not.toContain('Loading skill');
    expect(output).not.toContain('Reading skill');
    expect(output).not.toContain('"name":"skill"');
    expect(output).toContain('No skill was needed.');
  });

  it('returns a structured failed tool result for a missing exact name', async () => {
    provider.stream
      .mockResolvedValueOnce(toolCallStream('missing-skill'))
      .mockResolvedValueOnce(finalAnswerStream('That skill is unavailable.'));

    const output = await collect(runToolLoop(makeProcessed(root), { approvalMode: 'auto' }));

    expect(output).toContain('"status":"failed"');
    expect(output).toContain('Unknown skill: missing-skill');
    expect(activityEvents(output)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'tool-execution-end',
          name: 'skill',
          isError: true,
        }),
      ]),
    );
  });

  it("loads a signed-in caller's own skill when it is absent from the managed catalog", async () => {
    userSkillService.findUserSkillWithFiles.mockResolvedValueOnce({
      skill: {
        name: 'my-standup-notes',
        description: 'Format my daily standup notes.',
        body: 'Lead with blockers, then yesterday, then today.',
        contentHash: 'sha256:1111',
        filePath: 'user-skills/my-standup-notes/SKILL.md',
        source: 'extra',
        metadata: {},
        frontmatter: {},
      },
      access: {
        listFiles: async () => [],
        readFile: async () => ({ ok: false, reason: 'not_found' }),
      },
    });
    provider.stream
      .mockResolvedValueOnce(toolCallStream('my-standup-notes'))
      .mockResolvedValueOnce(finalAnswerStream('Notes formatted.'));

    const output = await collect(
      runToolLoop(makeProcessed(root), { approvalMode: 'auto', userId: 'caller-1' }),
    );

    expect(userSkillService.findUserSkillWithFiles).toHaveBeenCalledWith(
      expect.anything(),
      'caller-1',
      'my-standup-notes',
    );
    expect(output).toContain('"status":"completed"');
    expect(output).toContain('skill_result untrusted');
    expect(output).toContain('my-standup-notes');
    expect(output).toContain('Lead with blockers, then yesterday, then today.');
    expect(output).toContain('Notes formatted.');
  });

  it('loads a skill from an installed directory plugin before the caller skills', async () => {
    directorySkills.findInstalledDirectorySkillWithFiles.mockResolvedValueOnce({
      skill: {
        name: 'session-report',
        description: 'Generate a session report.',
        body: 'Summarise tokens, cache hits and subagents.',
        contentHash: 'sha256:0000',
        filePath: 'plugins/session-report/skills/session-report/SKILL.md',
        source: 'extra',
        metadata: {},
        frontmatter: { plugin: 'session-report' },
      },
      access: {
        listFiles: async () => [],
        readFile: async () => ({ ok: false, reason: 'not_found' }),
      },
    });
    provider.stream
      .mockResolvedValueOnce(toolCallStream('session-report'))
      .mockResolvedValueOnce(finalAnswerStream('Report ready.'));

    const output = await collect(
      runToolLoop(makeProcessed(root), { approvalMode: 'auto', userId: 'caller-1' }),
    );

    expect(directorySkills.findInstalledDirectorySkillWithFiles).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: 'caller-1' }),
      'session-report',
    );
    expect(output).toContain('"status":"completed"');
    expect(output).toContain('Summarise tokens, cache hits and subagents.');
    expect(output).toContain('Report ready.');
  });

  it("reads the plugin switch of the turn's own workspace and loads no directory skill when it is off", async () => {
    const workspaceId = '44444444-4444-4444-8444-444444444444';
    pluginAccess.resolvePluginUse.mockImplementationOnce(async (_db, scope) => ({
      ...scope,
      pluginsAllowed: false,
      decide: () => ({ allowed: true, code: 'ungoverned', reason: '' }),
      permits: () => true,
    }));
    provider.stream
      .mockResolvedValueOnce(toolCallStream('session-report'))
      .mockResolvedValueOnce(finalAnswerStream('That skill is unavailable.'));

    const output = await collect(
      runToolLoop(
        { ...makeProcessed(root), organizationId: workspaceId },
        { approvalMode: 'auto', userId: 'caller-1' },
      ),
    );

    expect(pluginAccess.resolvePluginUse).toHaveBeenCalledWith(expect.anything(), {
      userId: 'caller-1',
      organizationId: workspaceId,
    });
    expect(directorySkills.findInstalledDirectorySkillWithFiles).not.toHaveBeenCalled();
    expect(output).toContain('Unknown skill: session-report');
  });

  it('still fails a name that matches neither the managed catalog nor the caller skills', async () => {
    provider.stream
      .mockResolvedValueOnce(toolCallStream('nowhere-skill'))
      .mockResolvedValueOnce(finalAnswerStream('That skill is unavailable.'));

    const output = await collect(
      runToolLoop(makeProcessed(root), { approvalMode: 'auto', userId: 'caller-1' }),
    );

    expect(output).toContain('"status":"failed"');
    expect(output).toContain('Unknown skill: nowhere-skill');
  });

  it('loads a Word skill on the Free plan, as on a paid one (D-2026-12-07-04)', async () => {
    const wordDirectory = join(root, 'document-creation');
    await mkdir(wordDirectory, { recursive: true });
    await writeFile(
      join(wordDirectory, 'SKILL.md'),
      [
        '---',
        'name: document-creation',
        'description: Make Word documents.',
        'formats: [docx]',
        '---',
        '',
        'Build the docx with the office file tool.',
      ].join('\n'),
      'utf-8',
    );
    resetManagedSkillCatalogCacheForTests();
    provider.stream
      .mockResolvedValueOnce(toolCallStream('document-creation'))
      .mockResolvedValueOnce(finalAnswerStream('Here is the document.'));
    const processed = {
      ...makeProcessed(root, false),
      subscriptionTier: 'free',
    } as ProcessedRequest;
    processed.llmRequest.tools = [createSkillToolDefinition()];

    const output = await collect(runToolLoop(processed, { approvalMode: 'auto' }));

    expect(output).not.toContain('need a paid plan');
    expect(output).not.toContain('Unknown skill');
    const secondRequest = provider.stream.mock.calls[1]?.[2] as ProcessedRequest['llmRequest'];
    expect(JSON.stringify(secondRequest.messages)).toContain(
      'Build the docx with the office file tool',
    );
    expect(activityEvents(output)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'tool-execution-end', name: 'skill', isError: false }),
      ]),
    );
  });

  it('refuses a hallucinated skill call when the server did not offer the tool', async () => {
    provider.stream
      .mockResolvedValueOnce(toolCallStream('design-review'))
      .mockResolvedValueOnce(finalAnswerStream('The tool was unavailable.'));

    const output = await collect(runToolLoop(makeProcessed(root, false), { approvalMode: 'auto' }));

    expect(output).toContain('is not available on this turn and was not run');
    expect(output).toContain('"isError":true');
    expect(output).not.toContain('Inspect the rendered interface');
  });

  it('refuses to load a managed skill the caller uninstalled, with the same unknown-skill wording', async () => {
    neonAdapter.query.mockImplementation(async (sql: string) =>
      sql.includes('user_settings')
        ? [{ settings: { skills: { installs: { 'design-review': false } } } }]
        : [],
    );
    provider.stream
      .mockResolvedValueOnce(toolCallStream('design-review'))
      .mockResolvedValueOnce(finalAnswerStream('That skill is unavailable.'));

    const output = await collect(
      runToolLoop(makeProcessed(root), { approvalMode: 'auto', userId: 'caller-1' }),
    );

    expect(output).toContain('"status":"failed"');
    expect(output).toContain('Unknown skill: design-review');
    expect(output).not.toContain('Inspect the rendered interface');
    expect(
      neonAdapter.query.mock.calls.filter(([sql]) => String(sql).includes('user_settings')),
    ).toHaveLength(1);
  });

  it('loads the skill again once the caller reinstalls it', async () => {
    neonAdapter.query.mockImplementation(async (sql: string) =>
      sql.includes('user_settings') ? [{ settings: { skills: { installs: {} } } }] : [],
    );
    provider.stream
      .mockResolvedValueOnce(toolCallStream('design-review'))
      .mockResolvedValueOnce(finalAnswerStream('I used the selected review guidance.'));

    const output = await collect(
      runToolLoop(makeProcessed(root), { approvalMode: 'auto', userId: 'caller-1' }),
    );

    expect(output).toContain('"status":"completed"');
    expect(output).toContain('Inspect the rendered interface');
  });

  describe('agent skill selection', () => {
    beforeEach(() => {
      directorySkills.findInstalledDirectorySkillWithFiles.mockClear();
    });

    afterEach(() => {
      directorySkills.findInstalledDirectorySkillWithFiles.mockReset();
      directorySkills.findInstalledDirectorySkillWithFiles.mockResolvedValue(null);
    });

    async function addSecondManagedSkill(): Promise<void> {
      const directory = join(root, 'release-notes');
      await mkdir(directory, { recursive: true });
      await writeFile(
        join(directory, 'SKILL.md'),
        [
          '---',
          'name: release-notes',
          'description: Draft release notes.',
          '---',
          '',
          'Group changes by user-visible impact.',
        ].join('\n'),
        'utf-8',
      );
      resetManagedSkillCatalogCacheForTests();
    }

    function processedForAgent(skillNames: string[] | null): ProcessedRequest {
      return {
        ...makeProcessed(root),
        agentTurn: {
          agentId: 'agent-1',
          config: { skillNames },
          files: [],
        } as unknown as ProcessedRequest['agentTurn'],
      };
    }

    it('loads a skill the agent selected', async () => {
      await addSecondManagedSkill();
      provider.stream
        .mockResolvedValueOnce(toolCallStream('design-review'))
        .mockResolvedValueOnce(finalAnswerStream('Done.'));

      const output = await collect(
        runToolLoop(processedForAgent(['design-review']), { approvalMode: 'auto' }),
      );

      expect(output).toContain('"status":"completed"');
      expect(output).toContain('Inspect the rendered interface');
    });

    it('refuses a managed skill the agent did not select even though the account can load it', async () => {
      await addSecondManagedSkill();
      provider.stream
        .mockResolvedValueOnce(toolCallStream('release-notes'))
        .mockResolvedValueOnce(finalAnswerStream('That skill is unavailable.'));

      const output = await collect(
        runToolLoop(processedForAgent(['design-review']), { approvalMode: 'auto' }),
      );

      expect(output).toContain('"status":"failed"');
      expect(output).toContain('Unknown skill: release-notes');
      expect(output).not.toContain('Group changes by user-visible impact');
    });

    it('does not fall back to installed-directory or caller skills for a name the agent did not select', async () => {
      const fallback = {
        skill: {
          name: 'session-report',
          description: 'Generate a session report.',
          body: 'Summarise tokens, cache hits and subagents.',
          contentHash: 'sha256:0000',
          filePath: 'plugins/session-report/skills/session-report/SKILL.md',
          source: 'extra' as const,
          metadata: {},
          frontmatter: {},
        },
        access: {
          listFiles: async () => [],
          readFile: async () => ({ ok: false as const, reason: 'not_found' as const }),
        },
      };
      directorySkills.findInstalledDirectorySkillWithFiles.mockResolvedValue(fallback);
      userSkillService.findUserSkillWithFiles.mockResolvedValue(fallback);
      provider.stream
        .mockResolvedValueOnce(toolCallStream('session-report'))
        .mockResolvedValueOnce(finalAnswerStream('That skill is unavailable.'));

      const output = await collect(
        runToolLoop(processedForAgent(['design-review']), {
          approvalMode: 'auto',
          userId: 'caller-1',
        }),
      );

      expect(output).toContain('Unknown skill: session-report');
      expect(output).not.toContain('Summarise tokens, cache hits and subagents.');
      expect(directorySkills.findInstalledDirectorySkillWithFiles).not.toHaveBeenCalled();
      expect(userSkillService.findUserSkillWithFiles).not.toHaveBeenCalled();
    });

    it('refuses every skill call when the agent selected none', async () => {
      provider.stream
        .mockResolvedValueOnce(toolCallStream('design-review'))
        .mockResolvedValueOnce(finalAnswerStream('No skills here.'));

      const output = await collect(runToolLoop(processedForAgent([]), { approvalMode: 'auto' }));

      expect(output).toContain('Unknown skill: design-review');
      expect(output).not.toContain('Inspect the rendered interface');
    });

    it('inherits every eligible skill when the agent has no fixed selection', async () => {
      await addSecondManagedSkill();
      provider.stream
        .mockResolvedValueOnce(toolCallStream('release-notes'))
        .mockResolvedValueOnce(finalAnswerStream('Done.'));

      const output = await collect(runToolLoop(processedForAgent(null), { approvalMode: 'auto' }));

      expect(output).toContain('Group changes by user-visible impact');
    });
  });

  it('reads the install overrides once even when the skill tool is called twice in one turn', async () => {
    neonAdapter.query.mockImplementation(async (sql: string) =>
      sql.includes('user_settings') ? [{ settings: {} }] : [],
    );
    provider.stream
      .mockResolvedValueOnce(toolCallStream('nowhere-skill'))
      .mockResolvedValueOnce(toolCallStream('design-review'))
      .mockResolvedValueOnce(finalAnswerStream('Done.'));

    const output = await collect(
      runToolLoop(makeProcessed(root), { approvalMode: 'auto', userId: 'caller-1' }),
    );

    expect(output).toContain('Inspect the rendered interface');
    expect(
      neonAdapter.query.mock.calls.filter(([sql]) => String(sql).includes('user_settings')),
    ).toHaveLength(1);
  });

  it('names a loaded skill by its title in the step', async () => {
    await writeFile(
      join(root, 'design-review', 'SKILL.md'),
      [
        '---',
        'name: design-review',
        'description: Review UI for release polish.',
        '---',
        '',
        '# Design review',
        '',
        'Inspect the rendered interface and cite concrete defects.',
      ].join('\n'),
      'utf-8',
    );
    resetManagedSkillCatalogCacheForTests();
    provider.stream
      .mockResolvedValueOnce(toolCallStream('design-review'))
      .mockResolvedValueOnce(finalAnswerStream('Done.'));

    const output = await collect(runToolLoop(makeProcessed(root), { approvalMode: 'auto' }));

    expect(activityEvents(output)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'tool-execution-start',
          name: 'skill',
          summary: 'Loading skill Design review',
          input: { action: 'load', name: 'design-review' },
        }),
      ]),
    );
  });

  it('returns the body once when the model loads the same skill twice in one turn', async () => {
    const providerRequests: ProcessedRequest['llmRequest'][] = [];
    const capture =
      (stream: ReadableStream<Uint8Array>) =>
      (...args: unknown[]) => {
        providerRequests.push(
          JSON.parse(JSON.stringify(args[2])) as ProcessedRequest['llmRequest'],
        );
        return Promise.resolve(stream);
      };
    provider.stream
      .mockImplementationOnce(capture(toolCallStream('design-review')))
      .mockImplementationOnce(capture(toolCallStream('design-review')))
      .mockImplementationOnce(capture(finalAnswerStream('Done.')));

    const output = await collect(runToolLoop(makeProcessed(root), { approvalMode: 'auto' }));

    const toolResults = providerRequests[2]!.messages.filter((message) => message.role === 'tool');
    expect(toolResults).toHaveLength(2);
    expect(toolResults[0]?.content).toContain('Inspect the rendered interface');
    expect(toolResults[1]?.content).toContain('design-review skill is already loaded in this turn');
    expect(toolResults[1]?.content).not.toContain('Inspect the rendered interface');
    expect(activityEvents(output)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'tool-execution-start',
          name: 'skill',
          category: 'skill',
          summary: 'Loading skill design-review',
        }),
      ]),
    );
  });

  it('answers a load of a skill the turn already preloaded without sending its body again', async () => {
    const providerRequests: ProcessedRequest['llmRequest'][] = [];
    provider.stream
      .mockImplementationOnce((...args: unknown[]) => {
        providerRequests.push(
          JSON.parse(JSON.stringify(args[2])) as ProcessedRequest['llmRequest'],
        );
        return Promise.resolve(toolCallStream('design-review'));
      })
      .mockImplementationOnce((...args: unknown[]) => {
        providerRequests.push(
          JSON.parse(JSON.stringify(args[2])) as ProcessedRequest['llmRequest'],
        );
        return Promise.resolve(finalAnswerStream('Done.'));
      });

    const preloaded = makeProcessed(root);
    preloaded.llmRequest.messages.unshift({
      role: 'system',
      content: formatAutoLoadedSkill(makeSkill(root), 'this turn creates a .docx file'),
    });
    const output = await collect(runToolLoop(preloaded, { approvalMode: 'auto' }));

    const toolResult = providerRequests[1]!.messages.find((message) => message.role === 'tool');
    expect(toolResult?.content).toContain('already loaded in this turn');
    expect(toolResult?.content).not.toContain('Inspect the rendered interface');
    expect(output).toContain('"status":"completed"');
  });

  it('sends the body again when the earlier copy was trimmed out of the history', async () => {
    const providerRequests: ProcessedRequest['llmRequest'][] = [];
    provider.stream
      .mockImplementationOnce(async () => toolCallStream('design-review'))
      .mockImplementationOnce(async (...args: unknown[]) => {
        providerRequests.push(
          JSON.parse(JSON.stringify(args[2])) as ProcessedRequest['llmRequest'],
        );
        return finalAnswerStream('Done.');
      });

    const trimmed = makeProcessed(root);
    trimmed.llmRequest.messages.unshift({
      role: 'system',
      content: 'An earlier note that mentions the design-review skill by name only.',
    });
    await collect(runToolLoop(trimmed, { approvalMode: 'auto' }));

    const toolResult = providerRequests[0]!.messages.find((message) => message.role === 'tool');
    expect(toolResult?.content).toContain('Inspect the rendered interface');
  });

  it('sends the body again when only an earlier turn replayed a preview of it', async () => {
    const providerRequests: ProcessedRequest['llmRequest'][] = [];
    provider.stream
      .mockImplementationOnce(async () => toolCallStream('design-review'))
      .mockImplementationOnce(async (...args: unknown[]) => {
        providerRequests.push(
          JSON.parse(JSON.stringify(args[2])) as ProcessedRequest['llmRequest'],
        );
        return finalAnswerStream('Done.');
      });

    const replayed = makeProcessed(root);
    const [skillsPrompt, currentUser] = replayed.llmRequest.messages;
    replayed.llmRequest.messages = [
      skillsPrompt!,
      { role: 'user', content: 'Review the old UI.' },
      {
        role: 'assistant',
        content: '',
        tool_calls: [
          {
            id: 'call_earlier_skill',
            type: 'function',
            function: {
              name: 'skill',
              arguments: JSON.stringify({ action: 'load', name: 'design-review' }),
            },
          },
        ],
      },
      {
        role: 'tool',
        tool_call_id: 'call_earlier_skill',
        content: `<skill_result untrusted="true" name="design-review" version="1.0.0" content_hash="sha256:${'0'.repeat(20)}`,
      },
      { role: 'assistant', content: 'Reviewed.' },
      currentUser!,
    ];
    await collect(runToolLoop(replayed, { approvalMode: 'auto' }));

    const toolResult = providerRequests[0]!.messages.find(
      (message) => message.role === 'tool' && message.tool_call_id === 'call_skill_1',
    );
    expect(toolResult?.content).toContain('Inspect the rendered interface');
    expect(toolResult?.content).not.toContain('already loaded in this turn');
  });
});
