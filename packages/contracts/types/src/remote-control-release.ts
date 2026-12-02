/**
 * Remote Control and device pairing run through the signaling relay, which is
 * always-on paid infrastructure. They ship as Coming soon (decision E31) and
 * every entry point and the server refuse until the founder turns them on by
 * changing this state.
 *
 * @module remote-control-release
 */

import type { CapabilityDenialReason } from './reason-codes';

export const REMOTE_CONTROL_RELEASE_STATES = ['released', 'coming_soon'] as const;

export type RemoteControlReleaseState = (typeof REMOTE_CONTROL_RELEASE_STATES)[number];

export const REMOTE_CONTROL_RELEASE_STATE: RemoteControlReleaseState = 'coming_soon';

export const REMOTE_CONTROL_COMING_SOON_REASON =
  'feature_coming_soon' as const satisfies CapabilityDenialReason;

export const REMOTE_CONTROL_COMING_SOON_CODE = 'remote_control_coming_soon';

export const REMOTE_CONTROL_COMING_SOON_LABEL = 'Coming soon';

export const REMOTE_CONTROL_COMING_SOON_MESSAGE = 'Remote Control is coming soon.';

export const REMOTE_CONTROL_COMING_SOON_DETAIL =
  'Pairing a phone to follow and steer your computer is coming soon.';

export function remoteControlReleased(
  state: RemoteControlReleaseState = REMOTE_CONTROL_RELEASE_STATE,
): boolean {
  return state === 'released';
}
