import { modelRegistry } from '@agiworkforce/model-registry';

const PICK_ONLY_SLOTS: ReadonlySet<string> = new Set(
  (modelRegistry.policies.auto as { pickOnlySlots?: readonly string[] }).pickOnlySlots ?? [],
);

/**
 * A pick-only slot admits an explicit pick on the tiers that list it and
 * nothing else. Every automatic path asks this one predicate: a caller's slot
 * preference (utility calls, the speed profile) drops the slot, and Auto
 * continuity never carries a conversation onto a model only such a slot
 * admits. The compiler already refuses one that a task, backup or fallback names.
 */
export function isPickOnlySlot(slotId: string): boolean {
  return PICK_ONLY_SLOTS.has(slotId);
}
