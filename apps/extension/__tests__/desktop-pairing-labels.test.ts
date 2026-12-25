import { describe, expect, it } from 'vitest';
import { BROWSER_PAIRING_LABELS } from '@agiworkforce/types';
import messages from '../_locales/en/messages.json';

describe('the words AGI Desktop repeats when it says where to pair', () => {
  it('are the ones on the menu item and the button', () => {
    expect(messages.spMenuPairing.message).toBe(BROWSER_PAIRING_LABELS.menuItem);
    expect(messages.spPairingPair.message).toBe(BROWSER_PAIRING_LABELS.pair);
  });
});
