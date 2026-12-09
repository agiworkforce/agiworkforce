import JSZip from 'jszip';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createManagedOfficeFileToolDefinition } from '@/lib/services/managed-office-file-service';

type ToolLoopAnthropicModule = typeof import('./tool-loop-anthropic');
type RuntimeModule = typeof import('@/lib/e2b/runtime');
type GeneratedFilePersistModule = typeof import('@/lib/server/generated-file-persist');

const provider = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock('./tool-loop-anthropic', async (importOriginal) => ({
  ...(await importOriginal<ToolLoopAnthropicModule>()),
  buildToolLoopStream: provider.stream,
  buildServingRouteId: (...args: unknown[]) => args.join(':'),
}));

// No execution environment, as when the sandbox or its Office engine is unavailable.
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<RuntimeModule>()),
  getE2BExecutor: vi.fn().mockResolvedValue(null),
  pauseE2BSession: vi.fn().mockResolvedValue(undefined),
}));

const persistence = vi.hoisted(() => ({ persist: vi.fn() }));
vi.mock('@/lib/server/generated-file-persist', async (importOriginal) => ({
  ...(await importOriginal<GeneratedFilePersistModule>()),
  persistGeneratedFileBytes: persistence.persist,
  MAX_GENERATED_FILE_BYTES: 20 * 1024 * 1024,
}));

import { runToolLoop } from './tool-loop';
import type { ProcessedRequest } from './request-processor';
import { TEST_KILL_SWITCH_SUBJECT } from './__fixtures__/kill-switch-subject';

const PROMPT =
  'Create an Excel workbook named QA-1209-fruit with a table of apple 1.20, banana 0.50 and cherry 3.00, and a total row that uses a SUM formula.';

function stream(events: unknown[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')),
      );
      controller.close();
    },
  });
}

function workbookCall(rows: (string | number)[][]): ReadableStream<Uint8Array> {
  return stream([
    {
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: 'call_xlsx',
                type: 'function',
                function: {
                  name: 'create_office_file',
                  arguments: JSON.stringify({
                    format: 'xlsx',
                    filename: 'QA-1209-fruit',
                    title: 'Fruit prices',
                    sheets: [{ name: 'Fruit', rows }],
                  }),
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

function finalStream(): ReadableStream<Uint8Array> {
  return stream([
    { choices: [{ delta: { content: 'Your workbook is ready.' }, index: 0 }], model: 'test-model' },
    { choices: [{ delta: {}, finish_reason: 'stop', index: 0 }], model: 'test-model' },
  ]);
}

function makeProcessed(): ProcessedRequest {
  return {
    killSwitchSubject: TEST_KILL_SWITCH_SUBJECT,
    chatSurface: 'web' as const,
    requestId: 'req-office-workbook',
    chatRequest: {
      model: 'test-model',
      messages: [{ role: 'user', content: PROMPT }],
      stream: true,
      office_creation: true,
    },
    conversationId: undefined,
    requestedModel: 'test-model',
    provider: 'openai',
    organizationId: '11111111-1111-4111-8111-111111111111',
    estimatedCostCents: 0,
    estimatedPromptTokens: 0,
    maxTokens: 512,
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
      messages: [{ role: 'user', content: PROMPT }],
      max_tokens: 512,
      stream: true,
      tools: [createManagedOfficeFileToolDefinition()],
    },
  } as ProcessedRequest;
}

async function drain(generator: AsyncGenerator<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let text = '';
  for await (const chunk of generator) text += decoder.decode(chunk, { stream: true });
  return text;
}

function toolResult(): string {
  const lastRequest = provider.stream.mock.calls.at(-1)?.[2] as ProcessedRequest['llmRequest'];
  const message = lastRequest.messages.find(
    (entry) => (entry as { tool_call_id?: string }).tool_call_id === 'call_xlsx',
  ) as { content?: unknown } | undefined;
  return typeof message?.content === 'string' ? message.content : JSON.stringify(message?.content);
}

const STORED_FILE = {
  id: 'file-1',
  file_name: 'QA-1209-fruit.xlsx',
  mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  uri: '/api/files/file-1',
  byte_count: 1,
  kind: 'document',
  checksum_sha256: 'x',
  surface: 'web',
  previewable: true,
};

describe('create_office_file for a workbook with formulas and no execution environment', () => {
  beforeEach(() => {
    provider.stream.mockReset();
    persistence.persist.mockReset();
    persistence.persist.mockResolvedValue({ ok: true, file: STORED_FILE });
  });

  it('stores the workbook with its SUM formula and cached total and reports success', async () => {
    provider.stream
      .mockResolvedValueOnce(
        workbookCall([
          ['Fruit', 'Price'],
          ['apple', '1.20'],
          ['banana', '0.50'],
          ['cherry', '3.00'],
          ['Total', '=SUM(B2:B4)'],
        ]),
      )
      .mockResolvedValueOnce(finalStream());

    await drain(runToolLoop(makeProcessed(), { approvalMode: 'auto', userId: 'user-1' }));

    expect(persistence.persist).toHaveBeenCalledTimes(1);
    const stored = persistence.persist.mock.calls[0]![0] as { data: Buffer; filename: string };
    expect(stored.filename).toBe('QA-1209-fruit.xlsx');
    const sheet = await (
      await JSZip.loadAsync(stored.data)
    )
      .file('xl/worksheets/sheet1.xml')!
      .async('string');
    expect(sheet).toMatch(/<f>SUM\(B2:B4\)<\/f><v>4\.7<\/v>/);
    const result = JSON.parse(toolResult()) as Record<string, unknown>;
    expect(result).toMatchObject({
      ok: true,
      verification: { recalculation: 'calculated' },
      file: { name: 'QA-1209-fruit.xlsx' },
    });
    expect(result).not.toHaveProperty('notice');
  });

  it('stores a workbook whose formulas calculate on open and tells the model so in plain words', async () => {
    provider.stream
      .mockResolvedValueOnce(
        workbookCall([
          ['Fruit', 'Price', 'Middle'],
          ['apple', '1.20', '=MEDIAN(B2:B4)'],
        ]),
      )
      .mockResolvedValueOnce(finalStream());

    await drain(runToolLoop(makeProcessed(), { approvalMode: 'auto', userId: 'user-1' }));

    expect(persistence.persist).toHaveBeenCalledTimes(1);
    const result = JSON.parse(toolResult()) as { ok: boolean; notice?: string };
    expect(result).toMatchObject({ ok: true, verification: { recalculation: 'on_open' } });
    expect(result.notice).toContain('C2');
    expect(result.notice).not.toMatch(/fail|error|unavailable/i);
  });

  it('still reports failure when the workbook cannot be stored', async () => {
    persistence.persist.mockResolvedValue({ ok: false, error: 'storage unavailable' });
    provider.stream
      .mockResolvedValueOnce(
        workbookCall([
          ['Fruit', 'Price'],
          ['Total', '=SUM(B2:B2)'],
        ]),
      )
      .mockResolvedValueOnce(finalStream());

    await drain(runToolLoop(makeProcessed(), { approvalMode: 'auto', userId: 'user-1' }));

    expect(toolResult()).toBe('The Office file could not be attached.');
  });
});
