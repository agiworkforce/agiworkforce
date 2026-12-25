import { capabilityService } from '@/lib/served-capabilities';

/**
 * Whether a cloud voice reads messages today. While none does, the device's own
 * voice reads them and the text never leaves the browser.
 */
export function serverReadAloudServed(): boolean {
  return capabilityService('read_aloud') !== 'none';
}
