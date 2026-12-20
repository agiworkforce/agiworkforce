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
  notion: ['notion-search', 'notion-fetch'],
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

function gate(serverId: string, toolName: string) {
  return resolveToolCallGate(
    {
      qualifiedName: `mcp__${serverId}__${toolName}`,
      savedLevel: undefined,
      batchIntroducesUntrustedContent: false,
    },
    {
      approvalMode: 'manual',
      toolApprovalPolicy: 'auto_approve_read_only',
      unattended: false,
      deviceHostPresent: false,
      cloudHostPresent: false,
      untrustedContentInContext: false,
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
