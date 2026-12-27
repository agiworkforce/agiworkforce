import { MODEL_FAMILY_REGISTRY } from '@agiworkforce/types';
import { describe, expect, it } from 'vitest';

import {
  COUNCIL_AUTO_FAMILY,
  COUNCIL_FAMILY_LIST_OPTIONS,
  COUNCIL_FAMILY_SLOTS,
  decodeCouncilFamilies,
  decodeCouncilFamily,
  encodeCouncilFamily,
} from './council-families';

const everySlot = Object.values(MODEL_FAMILY_REGISTRY).map((family) => family.slot);

describe('the model families a council may be given', () => {
  it('are the text families of the registry, from several makers and every tier', () => {
    const families = COUNCIL_FAMILY_SLOTS.map((slot) => MODEL_FAMILY_REGISTRY[slot]);
    expect(families.length).toBeGreaterThan(1);
    expect(new Set(families.map((family) => family.provider)).size).toBeGreaterThan(2);
    expect(new Set(families.map((family) => family.tier))).toEqual(
      new Set(['fast', 'balanced', 'frontier']),
    );
  });

  it('leave out the image, embedding, transcription and live families', () => {
    const left = everySlot.filter((slot) => !COUNCIL_FAMILY_SLOTS.includes(slot));
    expect(left.length).toBeGreaterThan(0);
    for (const slot of left) expect(slot).toMatch(/image|embedding|transcribe|live/u);
    for (const slot of COUNCIL_FAMILY_SLOTS) {
      expect(slot).not.toMatch(/image|embedding|transcribe|live/u);
    }
  });

  it('survive being stored in a list and read back, in the order they were given', () => {
    const chosen = [...COUNCIL_FAMILY_SLOTS].reverse();
    const stored = chosen.map(encodeCouncilFamily);
    for (const entry of stored) expect(entry).toMatch(/^[A-Za-z0-9_.:-]+$/u);
    expect(new Set(COUNCIL_FAMILY_LIST_OPTIONS).size).toBe(COUNCIL_FAMILY_SLOTS.length);
    expect(decodeCouncilFamilies(stored)).toEqual(chosen);
    expect(decodeCouncilFamilies([])).toEqual([]);
    expect(decodeCouncilFamilies(['nobody:nothing', stored[0]!])).toEqual([chosen[0]]);
  });

  it('name one slot for one role, or none when the council chooses', () => {
    expect(decodeCouncilFamily(COUNCIL_AUTO_FAMILY)).toBeNull();
    expect(decodeCouncilFamily(COUNCIL_FAMILY_SLOTS[0]!)).toBe(COUNCIL_FAMILY_SLOTS[0]);
    expect(decodeCouncilFamily('nobody/nothing')).toBeNull();
  });
});
