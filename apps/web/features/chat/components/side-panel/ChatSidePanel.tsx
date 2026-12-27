'use client';

import type { ManagedCloudAgent } from '@agiworkforce/cloud-contracts';
import type { Message } from '@shared/stores/web-chat-store';
import { onDemand } from '@shared/components/OnDemand';
import type { PanelWindowControls } from '@/features/desktop-host/lib/panel-windows';
import { ArtifactsPanel } from '../artifacts/ArtifactsPanel';
import { ResearchPanel, type ResearchPanelProps } from '../research/ResearchPanel';
import { BrowserPanel } from './BrowserPanel';
import { FilesPanel, type PanelProject } from './FilesPanel';
import { SideChat } from './SideChat';
import { SidePanel } from './SidePanel';
import { SidePanelStart } from './SidePanelStart';
import type { SidePanelControls } from './use-side-panel';

const AgentThreadPanel = onDemand(() =>
  import('@/features/agents/components/AgentThreadPanel').then((m) => m.AgentThreadPanel),
);

const CouncilPanel = onDemand(() =>
  import('@/features/council/components/CouncilPanel').then((m) => m.CouncilPanel),
);

export interface ChatSidePanelProps {
  panel: SidePanelControls;
  coversChat: boolean;
  messages: Message[];
  sideChatParentId: string | null;
  project: PanelProject | null;
  agent: ManagedCloudAgent | null;
  /** The desktop app's browser is here; a web page has none to offer. */
  browser: boolean;
  research: Pick<ResearchPanelProps, 'onAskFollowUp' | 'onRunAgain'>;
  researchWindow: PanelWindowControls | null;
  onRequestEdits: (prompt: string) => boolean;
  onWriteFirst: () => void;
}

/** Every page of the side panel, and the page a new tab starts on. */
export function ChatSidePanel({
  panel,
  coversChat,
  messages,
  sideChatParentId,
  project,
  agent,
  browser,
  research,
  researchWindow,
  onRequestEdits,
  onWriteFirst,
}: ChatSidePanelProps) {
  if (!panel.open) return null;
  const agentName = agent?.name ?? null;
  const page = () => {
    switch (panel.active?.kind) {
      case 'file':
        return <ArtifactsPanel onRequestEdits={onRequestEdits} />;
      case 'files':
        return <FilesPanel messages={messages} project={project} onRequestEdits={onRequestEdits} />;
      case 'research':
        return (
          <ResearchPanel
            {...research}
            {...(researchWindow ? { windowControls: researchWindow } : {})}
          />
        );
      case 'agent':
        return agent ? <AgentThreadPanel agentId={agent.id} /> : null;
      case 'side-chat':
        return (
          <SideChat
            parentId={sideChatParentId}
            onClose={() => panel.close('side-chat')}
            onWriteFirst={onWriteFirst}
          />
        );
      case 'browser':
        return <BrowserPanel />;
      case 'council':
        return <CouncilPanel />;
      default:
        return (
          <SidePanelStart
            panel={panel}
            messages={messages}
            browser={browser}
            agentName={agentName}
          />
        );
    }
  };
  return (
    <SidePanel panel={panel} coversChat={coversChat} agentName={agentName}>
      {page()}
    </SidePanel>
  );
}
