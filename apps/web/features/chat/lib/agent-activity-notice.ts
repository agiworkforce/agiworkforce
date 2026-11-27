import type { AgentEventEnvelope } from '@agiworkforce/types';

export function isTerminalAgentEventEnvelope(envelope: AgentEventEnvelope): boolean {
  return (
    envelope.event.type === 'error' ||
    (envelope.event.type === 'stop' && envelope.event.reason === 'error')
  );
}
