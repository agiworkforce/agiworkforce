'use client';

import type { ManagedCloudAgent } from '@agiworkforce/cloud-contracts';

import { AgentAvatar } from './AgentAvatar';
import { PAGE_TITLE_CLASS } from '@agiworkforce/ui';

/**
 * What an agent's empty thread shows in place of the greeting: who it is and
 * the starters its builder gave it, as a custom GPT's first screen does.
 */
export function AgentThreadIntro({
  agent,
  onStarter,
}: {
  agent: ManagedCloudAgent;
  onStarter: (text: string) => void;
}) {
  return (
    <div className="flex w-full max-w-[760px] flex-col items-center gap-3 px-4 text-center">
      <AgentAvatar icon={agent.icon} accentColor={agent.accentColor} size="lg" />
      <h1 className={PAGE_TITLE_CLASS} style={{ fontFamily: 'var(--chat-font-greeting)' }}>
        {agent.name}
      </h1>
      {agent.description ? (
        <p className="max-w-xl text-base text-muted-foreground">{agent.description}</p>
      ) : null}
      {agent.conversationStarters.length > 0 ? (
        <ul aria-label="Conversation starters" className="mt-2 flex flex-wrap justify-center gap-2">
          {agent.conversationStarters.map((starter) => (
            <li key={starter}>
              <button
                type="button"
                onClick={() => onStarter(starter)}
                className="rounded-md border border-border px-4 py-2 text-sm text-foreground hover:bg-[var(--chat-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] pointer-coarse:min-h-11"
              >
                {starter}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
