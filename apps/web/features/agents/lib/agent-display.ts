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

export function agentStateLabel(
  agent: Pick<
    ManagedCloudAgent,
    'status' | 'isOwner' | 'publishedVersion' | 'hasUnpublishedChanges' | 'visibility' | 'ownerName'
  >,
): string {
  if (agent.status === 'paused') return 'Paused';
  if (agent.status === 'retired') return 'Retired';
  if (!agent.isOwner) return agent.ownerName ? `Shared by ${agent.ownerName}` : 'Shared with you';
  if (agent.publishedVersion === null) return 'Draft';
  const sharing =
    agent.visibility === 'workspace'
      ? 'Shared with workspace'
      : agent.visibility === 'people'
        ? 'Shared with people'
        : 'Only you';
  return agent.hasUnpublishedChanges ? `${sharing} · Unpublished changes` : sharing;
}
