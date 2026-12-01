import type { Metadata } from 'next';

import { WebAppShell } from '@shared/components/layout/WebAppShell';
import { AgentComputerPage } from '@/features/agent-computer';

export const metadata: Metadata = {
  title: 'Computer',
  robots: { index: false, follow: false },
};

export default async function AgentComputerRoute({
  params,
}: {
  params: Promise<{ agentId: string }>;
}) {
  const { agentId } = await params;
  return (
    <WebAppShell>
      <AgentComputerPage agentId={agentId} />
    </WebAppShell>
  );
}
