import { describe, expect, it, vi } from 'vitest';
import type { WebMcpToolDef } from '@/lib/mcp-tool-executor';
import type { OfferedMcpSkill } from '@/lib/connectors/mcp-skills';

vi.mock('server-only', () => ({}));

import { mcpSkillsForTurn, offerMcpSkillsToTurn } from './mcp-skill-offer';
import type { ProcessedRequest } from './request-processor';

function skill(connectorId: string, googleUserData = false): OfferedMcpSkill {
  return {
    connectorId,
    connectorLabel: connectorId,
    googleUserData,
    skill: {
      uri: `skill://${connectorId}/deal-review/SKILL.md`,
      name: 'deal-review',
      description: 'Review a deal.',
      frontmatter: { name: 'deal-review', description: 'Review a deal.' },
      resources: [],
    },
  };
}

function tool(serverId: string): WebMcpToolDef {
  return {
    qualifiedName: `mcp__${serverId}__search`,
    serverId,
    toolName: 'search',
    description: 'search',
    origin: 'connector',
    inputSchema: {},
  };
}

describe('mcpSkillsForTurn', () => {
  it('offers only skills of connectors the turn is offered, and Google ones only when routed', () => {
    const published = [skill('crm'), skill('blocked'), skill('google-drive', true)];
    const offered = [tool('crm'), tool('google-drive')];
    expect(mcpSkillsForTurn(published, offered, false).map((s) => s.connectorId)).toEqual(['crm']);
    expect(mcpSkillsForTurn(published, offered, true).map((s) => s.connectorId)).toEqual([
      'crm',
      'google-drive',
    ]);
    expect(mcpSkillsForTurn(undefined, offered, true)).toEqual([]);
  });
});

describe('offerMcpSkillsToTurn', () => {
  function request(): ProcessedRequest['llmRequest'] {
    return {
      model: 'fixture-model',
      messages: [
        { role: 'system', content: 'You are helpful.' },
        { role: 'user', content: 'Review the Acme deal.' },
      ],
      max_tokens: 512,
      stream: true,
      turnContext: { text: 'context', afterMessages: 1 },
    } as ProcessedRequest['llmRequest'];
  }

  it('adds the fenced notice and the skill tool once, and keeps the turn context aligned', () => {
    const llmRequest = request();
    offerMcpSkillsToTurn(llmRequest, [skill('crm')]);
    const inserted = llmRequest.messages.length - 2;
    expect(inserted).toBeGreaterThan(0);
    expect(JSON.stringify(llmRequest.messages)).toContain('mcp__crm__deal-review');
    expect(llmRequest.turnContext?.afterMessages).toBe(1 + inserted);
    expect(
      llmRequest.tools?.filter(
        (t) => (t as { function: { name: string } }).function.name === 'skill',
      ),
    ).toHaveLength(1);
    offerMcpSkillsToTurn(llmRequest, [skill('crm')]);
    expect(
      llmRequest.tools?.filter(
        (t) => (t as { function: { name: string } }).function.name === 'skill',
      ),
    ).toHaveLength(1);
  });

  it('changes nothing when no skill is offered', () => {
    const llmRequest = request();
    offerMcpSkillsToTurn(llmRequest, []);
    expect(llmRequest.messages).toHaveLength(2);
    expect(llmRequest.tools).toBeUndefined();
  });
});
