import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listCanonicalModels } from '@agiworkforce/types';

type ClaimedUserScopeDbModule = typeof import('@/lib/server/claimed-user-scope-db');
type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type E2BRuntimeModule = typeof import('@/lib/e2b/runtime');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type GeneratedFilePersistModule = typeof import('@/lib/server/generated-file-persist');

const mockBuildToolLoopStream = vi.fn();
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: (...args: unknown[]) => mockBuildToolLoopStream(...args),
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));

const mockGetE2BExecutor = vi.fn();
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<E2BRuntimeModule>()),
  getE2BExecutor: (...args: unknown[]) => mockGetE2BExecutor(...args),
  pauseE2BSession: vi.fn(),
}));

const scopedDb = vi.hoisted(() => ({ query: vi.fn(async () => []) }));
vi.mock('@/lib/server/claimed-user-scope-db', async (importOriginal) => {
  const actual = await importOriginal<ClaimedUserScopeDbModule>();
  return { ...actual, createClaimedUserScopedDb: () => scopedDb };
});
vi.mock('@/lib/server/neon-db', async (importOriginal) => {
  const emptyAdapter = {
    query: async () => [],
    execute: async () => 0,
    transaction: async (fn: (tx: unknown) => unknown) => fn(emptyAdapter),
    withUser: () => emptyAdapter,
    withOrg: () => emptyAdapter,
    dispose: async () => {},
  };
  return { ...(await importOriginal<NeonDbModule>()), getNeonDb: () => emptyAdapter };
});
vi.mock('@/lib/server/generated-file-persist', async (importOriginal) => ({
  ...(await importOriginal<GeneratedFilePersistModule>()),
  persistGeneratedFileBytes: vi.fn(),
  MAX_GENERATED_FILE_BYTES: 20 * 1024 * 1024,
}));

import { runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

// No operator switch is defined here; the store read is kept off the stubbed network.
vi.mock('@/lib/feature-flags/capability-gate', async (importOriginal) => ({
  ...(await importOriginal<CapabilityGateModule>()),
  assertCapabilityAvailable: vi.fn(async () => undefined),
}));
import type { ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';
import type { E2BExecutor, SandboxFileEntry } from '@/lib/e2b/types';
import { e2bExecutionToolDefs } from '@/lib/e2b/execution-tools';
import { RENDER_PAGES_TOOL } from '@/lib/e2b/page-render';
type CapabilityGateModule = typeof import('@/lib/feature-flags/capability-gate');

const VISION_MODEL = listCanonicalModels().find(
  (model) => model.capabilities.tools === true && model.capabilities.vision === true,
)!.id;
const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 7, 7]);
const WORK = '/home/user/.agi-render-test';
const DECK: SandboxFileEntry = {
  path: '/home/user/Sleep.pptx',
  name: 'Sleep.pptx',
  isDir: false,
  byteSize: 900,
  modifiedAt: '2026-11-27T01:00:00.000Z',
};

function sse(lines: unknown[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const line of lines)
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(line)}\n\n`));
      controller.close();
    },
  });
}

function call(id: string, name: string, args: Record<string, unknown>) {
  return sse([
    {
      choices: [
        {
          index: 0,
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
        },
      ],
      model: VISION_MODEL,
    },
    { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }], model: VISION_MODEL },
  ]);
}

function answer() {
  return sse([
    { choices: [{ index: 0, delta: { content: 'The deck checks out.' } }], model: VISION_MODEL },
    { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], model: VISION_MODEL },
  ]);
}

function deckExecutor(deckAlreadyInWorkspace: boolean): E2BExecutor {
  let deckSaved = deckAlreadyInWorkspace;
  return {
    runCode: vi.fn(async () => {
      deckSaved = true;
      return { ok: true, output: 'ok' };
    }),
    writeFile: vi.fn(async () => ({ ok: true, output: '' })),
    createFolder: vi.fn(),
    dispose: vi.fn(),
    listFiles: vi.fn(async (path: string) => (deckSaved && path === '/home/user' ? [DECK] : [])),
    runCommand: vi.fn(async ({ command }: { command: string }) => ({
      stdout: command.startsWith('python3')
        ? `${JSON.stringify({ pages: 1, first: 1, last: 1, dir: WORK, images: [`${WORK}/page-1.png`] })}\n`
        : '',
      stderr: '',
      exitCode: 0,
      ok: true,
      output: '',
    })),
    readFileBytes: vi.fn(async () => PNG),
  };
}

function deckTurn(): ProcessedRequest {
  const messages = [{ role: 'user', content: 'Make a four slide deck about sleep and check it.' }];
  return {
    chatSurface: 'web' as const,
    requestId: 'req-deck-trust',
    chatRequest: { model: VISION_MODEL, messages, stream: true, code_execution: true } as never,
    conversationId: undefined,
    requestedModel: VISION_MODEL,
    provider: 'openai',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 1000,
    usedFallback: false,
    fallbackReason: undefined,
    originalModel: VISION_MODEL,
    resolvedTaskType: 'coding' as never,
    classifierConfidence: 1,
    resolvedSlot: null,
    quotaFeature: 'chat' as never,
    quotaWarningHeader: null,
    isFlagshipRequest: false,
    indicResult: undefined as never,
    llmRequest: {
      model: VISION_MODEL,
      messages,
      max_tokens: 1000,
      stream: true,
      tools: [
        ...e2bExecutionToolDefs({ officeRendering: true, pageRendering: true }),
        {
          type: 'function',
          function: { name: 'search_files', description: 'Search files', parameters: {} },
        },
      ],
    },
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
  } as unknown as ProcessedRequest;
}

async function runDeckCheck(
  deckAlreadyInWorkspace: boolean,
  toolApprovalPolicy: ToolApprovalPolicy = 'auto_approve_read_only',
): Promise<string> {
  mockGetE2BExecutor.mockResolvedValue(deckExecutor(deckAlreadyInWorkspace));
  const steps = [
    call('call_build', 'execute_code', { language: 'python', code: 'build()' }),
    call('call_render', RENDER_PAGES_TOOL, { path: 'Sleep.pptx' }),
    call('call_check', 'execute_code', { language: 'python', code: 'check()' }),
    answer(),
  ];
  for (const step of steps) mockBuildToolLoopStream.mockImplementationOnce(async () => step);
  const decoder = new TextDecoder();
  let output = '';
  for await (const chunk of runToolLoop(deckTurn(), {
    approvalMode: 'manual',
    toolApprovalPolicy,
    userId: 'user-1',
  })) {
    output += decoder.decode(chunk);
  }
  return output;
}

describe('the deck page check after looking at rendered pages', () => {
  beforeEach(() => {
    mockBuildToolLoopStream.mockReset();
    mockGetE2BExecutor.mockReset();
    vi.stubEnv('AGI_E2B_EXECUTION', '1');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('runs the checker after looking at pages of the deck this turn built', async () => {
    const output = await runDeckCheck(false);

    expect(output).not.toContain('x_tool_approval_request');
    expect(output).toContain('The deck checks out.');
  });

  it('still asks before networked code once it has looked at a file it did not make', async () => {
    const output = await runDeckCheck(true);

    expect(output).toContain('x_tool_approval_request');
    expect(output).not.toContain('The deck checks out.');
  });

  it('runs the checker under Auto whichever file it looked at, since code is not a send', async () => {
    for (const deckAlreadyInWorkspace of [false, true]) {
      const output = await runDeckCheck(deckAlreadyInWorkspace, 'autonomous');

      expect(output, String(deckAlreadyInWorkspace)).not.toContain('x_tool_approval_request');
      expect(output, String(deckAlreadyInWorkspace)).toContain('The deck checks out.');
    }
  });
});
