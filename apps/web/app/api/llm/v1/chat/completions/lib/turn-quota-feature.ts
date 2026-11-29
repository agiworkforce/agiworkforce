import {
  deviceStepCapability,
  offeredDeviceStepTools,
  type DesktopHostDeclaration,
} from '@agiworkforce/local-runtime-contract';
import { getModelMetadataById } from '@agiworkforce/types';

export type QuotaFeature = 'chat' | 'image' | 'video' | 'computer_use';

const COMPUTER_USE_CAPABILITY = 'computer.use';

/** True when this turn hands the model control of the screen on the user's machine. */
export function turnOffersComputerUse(deviceHost: DesktopHostDeclaration | null): boolean {
  if (!deviceHost) return false;
  return offeredDeviceStepTools(deviceHost).some(
    (tool) => deviceStepCapability(tool) === COMPUTER_USE_CAPABILITY,
  );
}

/**
 * Which metered unit a chat turn counts against, read from the turn itself.
 *
 * It was read from the model's first routing slot, which is a property of the
 * catalog's slot order rather than of the turn: a model that serves computer
 * use also serves coding, so no turn was ever counted as computer use and the
 * monthly computer-use cap could not bind.
 */
export function turnQuotaFeature(input: {
  model: string;
  deviceHost: DesktopHostDeclaration | null;
}): QuotaFeature {
  const modelType = getModelMetadataById(input.model)?.modelType;
  if (modelType === 'image') return 'image';
  if (modelType === 'video') return 'video';
  return turnOffersComputerUse(input.deviceHost) ? 'computer_use' : 'chat';
}

/** The same declaration with screen control removed; every other device step stays. */
export function withoutComputerUse(deviceHost: DesktopHostDeclaration): DesktopHostDeclaration {
  return {
    ...deviceHost,
    capabilities: deviceHost.capabilities.filter(
      (capability) => capability !== COMPUTER_USE_CAPABILITY,
    ),
  };
}

/**
 * Told to the model on a turn whose screen control was withheld because the
 * monthly computer-use allowance is spent, so the answer says so instead of
 * the restriction being invisible.
 */
export function computerUseWithheldNotice(refusalMessage: string): string {
  return `Screen control on the user's computer is off for this message: ${refusalMessage} If the user asks you to operate their computer, tell them this plainly. Everything else works as usual.`;
}
