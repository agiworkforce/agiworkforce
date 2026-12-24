import { findRoutingSlotModel } from '@agiworkforce/types';

/**
 * Whether a cloud voice reads messages today. While none does, this device's own
 * voice reads them and the text never leaves the phone.
 */
export function serverReadAloudServed(): boolean {
  return findRoutingSlotModel('voice_speech') !== null;
}
