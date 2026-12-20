// Route params are reachable from any link another app or page opens, so a
// payload that makes a screen act (send a goal, pair a computer) never travels
// in one. The caller stages it here in memory and navigates; the screen takes
// it once.

export type RouteHandoffSlot =
  `cloud-code-goal:${string}` | 'companion-pairing-code' | `voice-start:${string}`;

const pending = new Map<RouteHandoffSlot, string>();
const listeners = new Set<() => void>();

export function stageRouteHandoff(slot: RouteHandoffSlot, payload: string): void {
  if (!payload) return;
  pending.set(slot, payload);
  for (const listener of [...listeners]) listener();
}

export function takeRouteHandoff(slot: RouteHandoffSlot): string | null {
  const payload = pending.get(slot);
  if (payload === undefined) return null;
  pending.delete(slot);
  return payload;
}

export function clearRouteHandoffs(): void {
  pending.clear();
}

export function subscribeRouteHandoffs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
