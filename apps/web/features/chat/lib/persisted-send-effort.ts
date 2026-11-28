import type { Message } from '@shared/stores/web-chat-store';
import type { ThinkingPreference } from '@shared/stores/thinking-store';

export interface PersistedSendEffort {
  preference: ThinkingPreference;
  sentAt: number;
}

function pathToLeaf(messages: readonly Message[], leafId: string | null): Message[] {
  const byId = new Map(messages.map((message) => [message.id, message]));
  const leaf = leafId ? byId.get(leafId) : undefined;
  if (!leaf) return [...messages];
  const path: Message[] = [];
  const seen = new Set<string>();
  for (let node: Message | undefined = leaf; node && !seen.has(node.id);) {
    seen.add(node.id);
    path.push(node);
    node = node.parentId ? byId.get(node.parentId) : undefined;
  }
  return path.reverse();
}

export function readPersistedSendEffort(
  messages: readonly Message[],
  leafId: string | null,
): PersistedSendEffort | null {
  const path = pathToLeaf(messages, leafId);
  for (let index = path.length - 1; index >= 0; index -= 1) {
    const message = path[index]!;
    const replay = message.role === 'user' ? message.metadata?.sendReplay : undefined;
    if (!replay?.thinkingEffort) continue;
    const sentAt = Date.parse(message.createdAt);
    return {
      preference: {
        effort: replay.thinkingEffort,
        enabled: replay.thinkingEnabled ?? replay.thinkingEffort !== 'none',
      },
      sentAt: Number.isFinite(sentAt) ? sentAt : 0,
    };
  }
  return null;
}
