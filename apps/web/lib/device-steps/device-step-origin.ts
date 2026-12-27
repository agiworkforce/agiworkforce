import type { DeviceSurface } from '@agiworkforce/cloud-contracts';
import type { CloudChatSurface } from '@/lib/free-chat-surface-policy';

/**
 * Where a turn was asked for, seen from the device its steps would go to.
 *
 * - `this_device`: in the device's own window, under the sign-in the device is
 *   registered with. That is not remote work.
 * - `unconfirmed`: the request names the device but carries another sign-in than
 *   the registration does, as it does until the first heartbeat after a new
 *   sign-in.
 * - `remote`: another device asked for it, such as a task from a paired phone.
 */
export type DeviceStepOrigin = 'this_device' | 'unconfirmed' | 'remote';

/**
 * The surface a chat's own device registers under, or null where a chat has no
 * device. An install id is one install only together with its surface.
 */
export function deviceSurfaceOf(surface: CloudChatSurface | undefined): DeviceSurface | null {
  return surface === 'desktop' || surface === 'mobile' ? surface : null;
}
