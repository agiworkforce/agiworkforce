import type { PromptCachePlan } from '@agiworkforce/types';

type CacheControl = { type: 'ephemeral'; ttl?: '5m' | '1h' };
type Marked = { cache_control?: CacheControl };

/**
 * Every block that can carry `cache_control`, in the order Anthropic renders
 * the prefix: tools, then system, then messages.
 */
function cacheableSlots(payload: Record<string, unknown>): Marked[] {
  const slots: Marked[] = [];
  const push = (value: unknown) => {
    if (value && typeof value === 'object') slots.push(value as Marked);
  };
  const tools = payload['tools'];
  if (Array.isArray(tools)) tools.forEach(push);
  const system = payload['system'];
  if (Array.isArray(system)) system.forEach(push);
  const messages = payload['messages'];
  if (Array.isArray(messages)) {
    for (const message of messages) {
      const content = (message as { content?: unknown } | null)?.content;
      if (Array.isArray(content)) content.forEach(push);
    }
  }
  return slots;
}

function isHourLong(control: CacheControl): boolean {
  return control.ttl === '1h';
}

/**
 * The last word on which breakpoints reach the wire, run on the finished
 * payload after every placer (the blocks a caller marked, the payload policy's
 * system and conversation markers) has run, because each rule is about the
 * request as a whole.
 *
 * A turn the plan will not cache, or a request nothing will repeat, loses
 * every breakpoint: a write is billed above plain input and only a later read
 * repays it. More than four breakpoints is a 400, so the earliest four stay.
 * An hour-long write is downgraded where the plan asks for short retention,
 * since it is charged at twice a five-minute one. And an hour-long entry must
 * precede every five-minute one or the request is a 400, so an hour-long
 * marker after a five-minute one becomes five minutes.
 */
export function finalizeAnthropicCacheBreakpoints(
  payload: Record<string, unknown>,
  plan: PromptCachePlan,
  reuse: 'conversation' | 'single_use' | undefined,
  lifetimesChosen = false,
): void {
  const writes = plan.cacheable && reuse !== 'single_use';
  // Lifetimes chosen per layer from observed reuse stand; otherwise only a
  // turn whose toolset earns long retention keeps an hour-long write.
  const longAllowed = lifetimesChosen || plan.retention === 'long';
  let kept = 0;
  let sawFiveMinute = false;
  for (const block of cacheableSlots(payload)) {
    const control = block.cache_control;
    if (control === undefined) continue;
    if (!writes || kept >= plan.maxBreakpoints) {
      delete block.cache_control;
      continue;
    }
    const hourLong = isHourLong(control) && longAllowed && !sawFiveMinute;
    block.cache_control = hourLong ? { type: control.type, ttl: '1h' } : { type: control.type };
    if (!hourLong) sawFiveMinute = true;
    kept += 1;
  }
}

/** Whether any block of the payload still asks for a cache write. */
export function payloadHasCacheBreakpoints(payload: Record<string, unknown>): boolean {
  return cacheableSlots(payload).some((block) => block.cache_control !== undefined);
}

/** Removes every breakpoint, for the one retry after a provider refused them. */
export function stripAnthropicCacheBreakpoints(payload: Record<string, unknown>): void {
  for (const block of cacheableSlots(payload)) delete block.cache_control;
}
