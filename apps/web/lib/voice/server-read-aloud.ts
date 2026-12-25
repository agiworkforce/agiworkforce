import { findRoutingSlotModel } from '@agiworkforce/types';

/**
 * Whether a cloud voice reads messages today. While none does, the device's own
 * voice reads them and the text never leaves the browser.
 */
export function serverReadAloudServed(): boolean {
  return findRoutingSlotModel('voice_speech') !== null;
}
