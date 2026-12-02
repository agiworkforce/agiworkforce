import type { ManagedCloudAgent } from '@agiworkforce/cloud-contracts';

export const AGENTS_HREF = '/chat/agents';
export const NEW_AGENT_HREF = `${AGENTS_HREF}/new`;

/** Opens the person's thread with the agent; the page creates it on the first visit. */
export function agentHref(agentId: string): string {
  return `${AGENTS_HREF}/${encodeURIComponent(agentId)}`;
}

/** The agent's settings: its definition, permissions, sharing and Delete. */
export function agentEditHref(agentId: string): string {
  return `${agentHref(agentId)}/edit`;
}

/** The thread itself when the person has one, so Back never lands on the opener. */
export function agentThreadHref(
  agent: Pick<ManagedCloudAgent, 'id' | 'threadConversationId'>,
): string {
  return agent.threadConversationId
    ? `/chat/${encodeURIComponent(agent.threadConversationId)}`
    : agentHref(agent.id);
}

export function agentCanChat(agent: Pick<ManagedCloudAgent, 'status'>): boolean {
  return agent.status === 'active';
}

export function isAssistant(agent: Pick<ManagedCloudAgent, 'kind' | 'isOwner'>): boolean {
  return agent.kind === 'assistant' && agent.isOwner;
}

type AgentAudienceFields = Pick<
  ManagedCloudAgent,
  'status' | 'isOwner' | 'publishedVersion' | 'hasUnpublishedChanges' | 'visibility' | 'ownerName'
>;

/**
 * Who can use the agent, which is the one thing a never-published agent leaves
 * to say once its lifecycle (Active, Paused, Retired) is shown beside it.
 */
export function agentAudienceLabel(agent: AgentAudienceFields): string {
  if (!agent.isOwner) return agent.ownerName ? `Shared by ${agent.ownerName}` : 'Shared with you';
  const sharing =
    agent.visibility === 'workspace'
      ? 'Shared with workspace'
      : agent.visibility === 'people'
        ? 'Shared with people'
        : 'Only you';
  return agent.publishedVersion !== null && agent.hasUnpublishedChanges
    ? `${sharing} · Unpublished changes`
    : sharing;
}

export function agentStateLabel(agent: AgentAudienceFields): string {
  if (agent.status === 'paused') return 'Paused';
  if (agent.status === 'retired') return 'Retired';
  if (agent.isOwner && agent.publishedVersion === null) return 'Draft';
  return agentAudienceLabel(agent);
}
