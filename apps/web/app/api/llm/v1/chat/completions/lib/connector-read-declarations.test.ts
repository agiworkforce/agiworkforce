import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';
import { codeModeCallableTools } from './code-mode-offer';
import { resolveToolCallGate } from './tool-call-gate';
import { resolveConnectorToolMetadata } from './tool-metadata';

// Reads of released connectors, as each vendor documents them, pass the gate
// as declared reads, become callable from a Code Mode script, and nothing the
// documentation leaves open is declared.
const DOCUMENTED_READS: Record<string, readonly string[]> = {
  notion: ['notion-search'],
  jira: ['getJiraIssue', 'searchJiraIssuesUsingJql'],
  confluence: ['getConfluenceContent', 'searchConfluence'],
};
const LEFT_OPEN: Record<string, readonly string[]> = {
  notion: [
    'notion-ai-search',
    'notion-create-pages',
    'notion-update-page',
    'notion-create-database',
    'notion-spawn-session',
    'notion-list-agents',
  ],
  jira: ['createJiraIssue'],
  confluence: ['read_confluence', 'search_confluence', 'write_confluence'],
  canva: ['read_design', 'edit_design'],
};

function tool(serverId: string, toolName: string): WebMcpToolDef {
  return {
    qualifiedName: `mcp__${serverId}__${toolName}`,
    serverId,
    toolName,
    description: toolName,
    origin: 'connector',
    inputSchema: {},
  };
}

function gate(
  serverId: string,
  toolName: string,
  options: {
    policy?: 'auto_approve_read_only' | 'autonomous';
    untrustedContentInContext?: boolean;
    savedLevel?: 'allow';
  } = {},
) {
  return resolveToolCallGate(
    {
      qualifiedName: `mcp__${serverId}__${toolName}`,
      savedLevel: options.savedLevel,
      batchIntroducesUntrustedContent: false,
    },
    {
      approvalMode: 'manual',
      toolApprovalPolicy: options.policy ?? 'auto_approve_read_only',
      unattended: false,
      deviceHostPresent: false,
      cloudHostPresent: false,
      untrustedContentInContext: options.untrustedContentInContext ?? false,
      sensitiveSourceAvailable: true,
    },
  );
}

describe.each(Object.entries(DOCUMENTED_READS))('%s documented reads', (serverId, reads) => {
  it('are declared reads that the read-only level runs and a script may call', () => {
    for (const name of reads) {
      expect(resolveConnectorToolMetadata(serverId, name)).toMatchObject({
        actionClass: 'read',
        reversible: true,
        acceptsUntrustedContent: true,
        createsEgressPath: false,
        declared: true,
      });
      expect(gate(serverId, name)).toMatchObject({
        verdict: 'allow',
        reason: 'account_default_read_only',
      });
    }
    const callable = codeModeCallableTools(reads.map((name) => tool(serverId, name)));
    expect(callable.map((entry) => entry.name)).toEqual(
      reads.map((name) => `mcp__${serverId}__${name}`),
    );
  });
});

describe.each(Object.entries(LEFT_OPEN))(
  '%s tools the documentation leaves open',
  (serverId, names) => {
    it('stay undeclared: they ask and no script may call them', () => {
      for (const name of names) {
        expect(resolveConnectorToolMetadata(serverId, name).declared).toBe(false);
        expect(gate(serverId, name).verdict).toBe('ask');
      }
      expect(codeModeCallableTools(names.map((name) => tool(serverId, name)))).toEqual([]);
    });
  },
);

// notion-fetch also opens connected-source items (Slack, Google Drive, GitHub,
// Gmail and others) by an id or URL, and Notion's reference does not say which
// URLs it refuses, so it is a read that keeps the egress leg.
describe('notion-fetch, a documented read that reaches other sources', () => {
  it('is a declared read with an egress path that fetches by address', () => {
    expect(resolveConnectorToolMetadata('notion', 'notion-fetch')).toMatchObject({
      actionClass: 'read',
      reversible: true,
      acceptsUntrustedContent: true,
      createsEgressPath: true,
      fetchesUrl: true,
      declared: true,
    });
  });

  it('asks under the read-only level, which runs only reads without egress', () => {
    expect(gate('notion', 'notion-fetch')).toMatchObject({
      verdict: 'ask',
      reason: 'manual_approval_mode',
    });
  });

  it('asks again with outside content and a private source in reach, even after a saved allow', () => {
    expect(
      gate('notion', 'notion-fetch', { untrustedContentInContext: true, savedLevel: 'allow' }),
    ).toMatchObject({ verdict: 'ask', reason: 'lethal_trifecta' });
    // notion-search stays outside the triple: it opens nothing by a model-built address.
    expect(
      gate('notion', 'notion-search', { untrustedContentInContext: true, savedLevel: 'allow' }),
    ).toMatchObject({ verdict: 'allow', reason: 'always_allow' });
  });

  it('asks under autonomous too once outside content is in the run, and runs before that', () => {
    expect(
      gate('notion', 'notion-fetch', { policy: 'autonomous', untrustedContentInContext: true }),
    ).toMatchObject({ verdict: 'ask', heldForInjection: true });
    expect(
      gate('notion', 'notion-fetch', {
        policy: 'autonomous',
        untrustedContentInContext: true,
        savedLevel: 'allow',
      }),
    ).toMatchObject({ verdict: 'ask', reason: 'lethal_trifecta' });
    expect(gate('notion', 'notion-fetch', { policy: 'autonomous' })).toMatchObject({
      verdict: 'allow',
    });
    // notion-search opens nothing by a model-built address, so it still runs.
    expect(
      gate('notion', 'notion-search', { policy: 'autonomous', untrustedContentInContext: true }),
    ).toMatchObject({ verdict: 'allow' });
  });
});
