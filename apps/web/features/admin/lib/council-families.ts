import {
  MODEL_FAMILY_REGISTRY,
  getModelRegistryFacts,
  type ModelFamilySlot,
} from '@agiworkforce/types';

/** The setting value that lets the council choose the family itself. */
export const COUNCIL_AUTO_FAMILY = 'auto';

function readsAndWritesText(modelId: string): boolean {
  const capabilities = getModelRegistryFacts(modelId)?.capabilities;
  return capabilities?.textInput === true && capabilities.textOutput === true;
}

/** Every family slot whose live model reads and writes text, so it can take part in a council. */
export const COUNCIL_FAMILY_SLOTS: readonly ModelFamilySlot[] = Object.values(MODEL_FAMILY_REGISTRY)
  .filter((family) => readsAndWritesText(family.activeModelId))
  .map((family) => family.slot);

/** A list setting refuses `/`, so a slot is stored there as `provider:family`. */
export function encodeCouncilFamily(slot: ModelFamilySlot): string {
  return slot.replace('/', ':');
}

export const COUNCIL_FAMILY_LIST_OPTIONS: readonly string[] =
  COUNCIL_FAMILY_SLOTS.map(encodeCouncilFamily);

/** The slots a stored list names, in its order. An entry no slot answers to is left out. */
export function decodeCouncilFamilies(entries: readonly string[]): ModelFamilySlot[] {
  return entries.flatMap(
    (entry) => COUNCIL_FAMILY_SLOTS.find((slot) => encodeCouncilFamily(slot) === entry) ?? [],
  );
}

/** The slot a single-family setting names, or null when the council chooses. */
export function decodeCouncilFamily(value: string): ModelFamilySlot | null {
  return COUNCIL_FAMILY_SLOTS.find((slot) => slot === value) ?? null;
}
