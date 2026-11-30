export function agentComputerHref(agentId: string): string {
  return `/chat/computer/${encodeURIComponent(agentId)}`;
}
