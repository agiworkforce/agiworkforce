import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { DesktopHostDeclaration } from '@agiworkforce/local-runtime-contract';
import type { ProcessedRequest } from '@/app/api/llm/v1/chat/completions/lib/request-processor';
import { logger } from '@/lib/logger';
import {
  clearDeviceForSteps,
  readRegisteredDevice,
  type DeviceStepClearance,
} from '@/lib/device-steps/device-registry';
import { deviceSurfaceOf } from './device-step-origin';

type DeviceTurn = Pick<ProcessedRequest, 'chatSurface' | 'deviceStepOrigin'>;

// Apart from the durable steps: a workflow keeps what a step file exports, and may hold no code that needs Node.
export async function readDeviceClearance(
  db: DatabaseAdapter,
  userId: string,
  turn: DeviceTurn,
  declaration: DesktopHostDeclaration,
): Promise<DeviceStepClearance> {
  const device = await readRegisteredDevice(db, {
    userId,
    surface: deviceSurfaceOf(turn.chatSurface),
    installId: declaration.deviceId,
  });
  return clearDeviceForSteps(declaration, device, turn.deviceStepOrigin);
}

export const UNCONFIRMED_DEVICE_REASON =
  'This device could not be confirmed, so no step was sent to it.';

/**
 * The same check for a turn that runs inside its own request, which has no
 * durable step to wait in: a device that is only asleep keeps its steps.
 */
export async function withClearedDevice(
  db: DatabaseAdapter,
  userId: string,
  processed: ProcessedRequest,
): Promise<ProcessedRequest> {
  const { deviceHost, ...rest } = processed;
  if (!deviceHost) return processed;
  const reason = await readDeviceClearance(db, userId, processed, deviceHost).then(
    (clearance) => (clearance.decision === 'withdrawn' ? clearance.reason : null),
    (error: unknown) => {
      logger.warn(
        { error },
        '[device-clearance] device registry unreadable; withdrawing its steps',
      );
      return UNCONFIRMED_DEVICE_REASON;
    },
  );
  if (reason === null) return processed;
  return {
    ...rest,
    deviceWithdrawal: {
      deviceId: deviceHost.deviceId,
      deviceName: deviceHost.deviceName,
      reason,
    },
  };
}
