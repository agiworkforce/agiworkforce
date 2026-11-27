import { describe, expect, it } from 'vitest';
import { classifyToolLoopInputs, withoutAnswerUiTool } from './tool-loop-routing';
import { webSearchToolDef } from '@/lib/web-search/web-search-tool';
import { urlFetchToolDef } from '@/lib/url-fetch/url-fetch-tool';
import { e2bExecutionToolDefs } from '@/lib/e2b/execution-tools';
import { createManagedOfficeFileToolDefinition } from '@/lib/services/managed-office-file-service';
import { createMapSearchToolDefinition } from '@/lib/services/map-search-tool-service';
import { answerUiToolDefinition } from '@/lib/services/answer-ui-tool-service';
import { createCurrencyToolDefinition } from '@/lib/services/currency-tool-service';
import { createQuizToolDefinition } from '@/lib/services/quiz-tool-service';
import { createStockQuoteToolDefinition } from '@/lib/services/stock-quote/stock-quote-tool-service';
import { createTimeToolDefinition } from '@/lib/services/time-tool-service';
import { createTranslationToolDefinition } from '@/lib/services/translation-tool-service';
import { createWeatherToolDefinition } from '@/lib/services/weather-tool-service';
import { fileSearchToolDefinitions } from '@/lib/server/tools/file-search-tool';
import { memoryToolDefinitions } from '@/lib/server/tools/memory-tools';
import { pluginDraftToolDefinition } from '@/lib/server/tools/plugin-draft-tool';
import { scheduleToolDefinition } from '@/lib/server/tools/schedule-tool';
import type { ToolApprovalPolicy } from '@shared/types/toolApprovalPolicy';

const ASK_EVERY_TIME: ToolApprovalPolicy = 'ask_every_time';
const AUTO_APPROVE_READ_ONLY: ToolApprovalPolicy = 'auto_approve_read_only';

/**
 * `approvalMode` is the account's Tool Approvals setting applied to the tools
 * this turn offers. It used to be `hasMcpTools ? 'manual' : 'auto'`, which made
 * the setting govern connectors and MCP only: under "Ask before every action" a
 * web search still ran unprompted, because 'auto' short-circuits the gate
 * before the policy is ever read. Each case below states what one of the two
 * options promises in its own copy.
 */
describe('classifyToolLoopInputs', () => {
  it('keeps a negotiated caller-only turn in the managed loop without bypassing its policy', () => {
    const tools = [
      {
        type: 'function',
        function: { name: 'read_dom', parameters: { type: 'object', properties: {} } },
      },
    ];
    expect(classifyToolLoopInputs([], tools, ASK_EVERY_TIME).shouldRun).toBe(false);
    expect(
      classifyToolLoopInputs([], tools, ASK_EVERY_TIME, { callerContinuation: true }),
    ).toMatchObject({ shouldRun: true, approvalMode: 'manual' });
  });
  it('asks for the platform web-search tool under the fail-closed default', () => {
    expect(classifyToolLoopInputs([], [webSearchToolDef()], ASK_EVERY_TIME)).toEqual({
      hasMcpTools: false,
      hasExecutionTools: false,
      hasImageTools: false,
      hasUrlFetchTools: false,
      hasWebSearchTools: true,
      hasSkillTools: false,
      hasOfficeFileTools: false,
      hasMapSearchTools: false,
      hasPlaceTools: false,
      hasProductComparisonTools: false,
      hasAnswerUiTools: false,
      hasCardTools: false,
      hasDeviceStepTools: false,
      hasFileSearchTools: false,
      hasScheduleTools: false,
      hasPluginDraftTools: false,
      hasMemoryTools: false,
      shouldRun: true,
      approvalMode: 'manual',
    });
  });

  it('runs the loop for a provider-run search only when the turn requires that search', () => {
    const providerRunSearch = [
      { type: 'web_search_20260209', name: 'web_search', allowed_callers: ['direct'], max_uses: 3 },
    ];

    expect(classifyToolLoopInputs([], providerRunSearch, AUTO_APPROVE_READ_ONLY).shouldRun).toBe(
      false,
    );
    const required = classifyToolLoopInputs([], providerRunSearch, AUTO_APPROVE_READ_ONLY, {
      requiredNativeSearch: true,
    });
    expect(required.shouldRun).toBe(true);
    expect(required.hasWebSearchTools).toBe(false);
    expect(required.approvalMode).toBe('auto');
  });

  it('does not start the loop for the answer UI tool alone, and lets it run unasked on a loop turn', () => {
    const result = classifyToolLoopInputs([], [answerUiToolDefinition()], 'autonomous');
    expect(result.hasAnswerUiTools).toBe(true);
    expect(result.shouldRun).toBe(false);
    expect(result.approvalMode).toBe('auto');
    expect(
      classifyToolLoopInputs([], [answerUiToolDefinition(), webSearchToolDef()], 'autonomous')
        .shouldRun,
    ).toBe(true);
    expect(
      classifyToolLoopInputs([], [answerUiToolDefinition()], AUTO_APPROVE_READ_ONLY).approvalMode,
    ).toBe('auto');
  });

  it.each([
    ['weather', createWeatherToolDefinition],
    ['world time', createTimeToolDefinition],
    ['translation', createTranslationToolDefinition],
    ['currency', createCurrencyToolDefinition],
    ['quiz', createQuizToolDefinition],
    ['stock quote', createStockQuoteToolDefinition],
  ])('starts the loop for the %s card tool, which only the loop runs', (_label, definition) => {
    const result = classifyToolLoopInputs([], [definition()], 'autonomous');
    expect(result.hasCardTools).toBe(true);
    expect(result.shouldRun).toBe(true);
  });

  it('drops the answer UI tool from a turn that stays off the loop and keeps every other tool', () => {
    const search = webSearchToolDef();
    expect(withoutAnswerUiTool([answerUiToolDefinition()])).toBeUndefined();
    expect(withoutAnswerUiTool([answerUiToolDefinition(), search])).toEqual([search]);
    const untouched = [search];
    expect(withoutAnswerUiTool(untouched)).toBe(untouched);
    expect(withoutAnswerUiTool(undefined)).toBeUndefined();
  });

  it('runs the loop for a device step, which only a suspended loop can carry out', () => {
    const result = classifyToolLoopInputs(
      [],
      [{ type: 'function', function: { name: 'device_read_file', parameters: {} } }],
      ASK_EVERY_TIME,
    );
    expect(result.hasDeviceStepTools).toBe(true);
    expect(result.shouldRun).toBe(true);
  });

  it('runs the loop for a schedule, skill draft, project file or memory tool, which only the loop executes', () => {
    const offers = [
      memoryToolDefinitions(),
      [scheduleToolDefinition()],
      [pluginDraftToolDefinition()],
      fileSearchToolDefinitions(),
    ];
    for (const tools of offers) {
      expect(classifyToolLoopInputs([], tools, AUTO_APPROVE_READ_ONLY).shouldRun).toBe(true);
      expect(
        classifyToolLoopInputs([], [...tools, answerUiToolDefinition()], AUTO_APPROVE_READ_ONLY)
          .shouldRun,
      ).toBe(true);
    }
  });

  it('runs web search without asking when the account auto-approves read-only work', () => {
    const result = classifyToolLoopInputs([], [webSearchToolDef()], AUTO_APPROVE_READ_ONLY);

    expect(result.hasWebSearchTools).toBe(true);
    expect(result.approvalMode).toBe('auto');
  });

  it('runs sandboxed code and a page fetch without asking once read-only work is auto-approved', () => {
    const tools = [
      ...e2bExecutionToolDefs().filter((tool) => tool.function.name === 'execute_code'),
      urlFetchToolDef(),
    ];

    expect(classifyToolLoopInputs([], tools, AUTO_APPROVE_READ_ONLY)).toMatchObject({
      hasExecutionTools: true,
      hasUrlFetchTools: true,
      shouldRun: true,
      approvalMode: 'auto',
    });
    expect(classifyToolLoopInputs([], tools, ASK_EVERY_TIME).approvalMode).toBe('manual');
  });

  it('asks before the sandbox writes a file under either policy', () => {
    for (const policy of [ASK_EVERY_TIME, AUTO_APPROVE_READ_ONLY]) {
      const result = classifyToolLoopInputs([], e2bExecutionToolDefs(), policy);
      expect(result.hasExecutionTools).toBe(true);
      expect(result.shouldRun).toBe(true);
      expect(result.approvalMode).toBe('manual');
    }
  });

  it('runs a local map-search card unattended once read-only work is auto-approved', () => {
    // search_maps is the shape the read-only option was written for: it reads,
    // it is reversible, and it opens no egress path.
    const result = classifyToolLoopInputs(
      [],
      [createMapSearchToolDefinition()],
      AUTO_APPROVE_READ_ONLY,
    );

    expect(result).toMatchObject({
      hasMapSearchTools: true,
      shouldRun: true,
      approvalMode: 'auto',
    });
  });

  it('asks for a map-search card when the account asks for everything', () => {
    expect(
      classifyToolLoopInputs([], [createMapSearchToolDefinition()], ASK_EVERY_TIME).approvalMode,
    ).toBe('manual');
  });

  it('asks before creating an Office file, which writes, under either policy', () => {
    for (const policy of [ASK_EVERY_TIME, AUTO_APPROVE_READ_ONLY]) {
      expect(
        classifyToolLoopInputs([], [createManagedOfficeFileToolDefinition()], policy),
      ).toMatchObject({ hasOfficeFileTools: true, shouldRun: true, approvalMode: 'manual' });
    }
  });

  it('defaults to the fail-closed policy when no caller supplies one', () => {
    expect(classifyToolLoopInputs([], [webSearchToolDef()]).approvalMode).toBe('manual');
  });

  it('keeps MCP calls manual even when safe platform tools are also present', () => {
    const result = classifyToolLoopInputs(
      [
        {
          serverId: 'github',
          toolName: 'create_issue',
          qualifiedName: 'github__create_issue',
          description: 'Create an issue',
          inputSchema: { type: 'object' },
        },
      ],
      [webSearchToolDef()],
      AUTO_APPROVE_READ_ONLY,
    );

    expect(result.shouldRun).toBe(true);
    expect(result.approvalMode).toBe('manual');
  });

  it('keeps an undeclared MCP tool manual even where the policy auto-approves ours', () => {
    // Nothing in PLATFORM_TOOL_METADATA describes a third-party tool, so it can
    // never satisfy the read-only option however harmless its name looks.
    const result = classifyToolLoopInputs(
      [
        {
          serverId: 'notion',
          toolName: 'search',
          qualifiedName: 'notion__search',
          description: 'Search pages',
          inputSchema: { type: 'object' },
        },
      ],
      [createMapSearchToolDefinition()],
      AUTO_APPROVE_READ_ONLY,
    );

    expect(result.approvalMode).toBe('manual');
  });

  it('stays on the single-turn path when no executable loop tool is present', () => {
    expect(classifyToolLoopInputs([], undefined, ASK_EVERY_TIME)).toMatchObject({
      shouldRun: false,
      approvalMode: 'auto',
    });
  });
});
