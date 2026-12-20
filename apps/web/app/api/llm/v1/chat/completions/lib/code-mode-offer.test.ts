import { describe, expect, it, vi } from 'vitest';

import { e2bExecutionToolDefs } from '@/lib/e2b/execution-tools';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';

vi.mock('server-only', () => ({}));

import { codeModeCallableTools, offerCodeModeToTurn } from './code-mode-offer';
import type { ProcessedRequest } from './request-processor';

function tool(serverId: string, toolName: string, origin: 'connector' | 'operator' = 'connector') {
  return {
    qualifiedName: `mcp__${serverId}__${toolName}`,
    serverId,
    toolName,
    description: `${toolName} tool`,
    origin,
    inputSchema: {},
  } satisfies WebMcpToolDef;
}

const DIFF = tool('github', 'get_pull_request_diff');
const COMMENT = tool('github', 'post_issue_comment');
const GMAIL = tool('gmail', 'search_threads');
const CUSTOM = tool('crm', 'search');
const OPERATOR = tool('docs', 'search', 'operator');

function request(tools: unknown[] | undefined): ProcessedRequest['llmRequest'] {
  return {
    model: 'fixture-model',
    messages: [{ role: 'user', content: 'Summarise the open pull requests.' }],
    max_tokens: 512,
    stream: true,
    ...(tools ? { tools } : {}),
  } as ProcessedRequest['llmRequest'];
}

function names(llmRequest: ProcessedRequest['llmRequest']): string[] {
  return (llmRequest.tools ?? []).map(
    (entry) => (entry as { function: { name: string } }).function.name,
  );
}

describe('codeModeCallableTools', () => {
  it('keeps declared connector reads and drops sends, undeclared, operator and Google tools', () => {
    expect(codeModeCallableTools([DIFF, COMMENT, GMAIL, CUSTOM, OPERATOR])).toEqual([
      { name: DIFF.qualifiedName, description: DIFF.description },
    ]);
  });
});

describe('codeModeCallableTools and records of money and health', () => {
  it('drops bank and health records, although the bank reads are declared reads', () => {
    const bank = tool('bank-accounts', 'get_transactions');
    const health = tool('healthex', 'get_records');
    expect(codeModeCallableTools([DIFF, bank, health])).toEqual([
      { name: DIFF.qualifiedName, description: DIFF.description },
    ]);
  });
});

describe('offerCodeModeToTurn', () => {
  it('offers the script tool beside the sandbox tool when a connector read is callable', () => {
    const llmRequest = request(e2bExecutionToolDefs());
    offerCodeModeToTurn(llmRequest, [DIFF]);
    expect(names(llmRequest)).toContain('run_tool_script');
    offerCodeModeToTurn(llmRequest, [DIFF]);
    expect(names(llmRequest).filter((name) => name === 'run_tool_script')).toHaveLength(1);
  });

  it('offers nothing to a turn that cannot run code, so its model calls tools one by one', () => {
    const llmRequest = request(undefined);
    offerCodeModeToTurn(llmRequest, [DIFF]);
    expect(llmRequest.tools).toBeUndefined();
  });

  it('offers nothing when no connector read could be called from a script', () => {
    const llmRequest = request(e2bExecutionToolDefs());
    offerCodeModeToTurn(llmRequest, [COMMENT, GMAIL, CUSTOM]);
    expect(names(llmRequest)).not.toContain('run_tool_script');
  });
});
