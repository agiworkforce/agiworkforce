import 'server-only';

import { deviceOperatingSystem } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { DesktopHostDeclaration } from '@agiworkforce/local-runtime-contract';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { createAgentEventStreamEmitter } from '@/app/api/llm/v1/chat/completions/lib/agent-event-stream';
import type { ProcessedRequest } from '@/app/api/llm/v1/chat/completions/lib/request-processor';
import { logger } from '@/lib/logger';
import { appendCloudAgentEvent, getCloudAgentRun } from '@/lib/services/cloud-agent-run-service';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  clearDeviceForSteps,
  readRegisteredDevice,
  type DeviceStepClearance,
} from '@/lib/device-steps/device-registry';
import {
  parseCloudAgentWorkflowInput,
  type CloudAgentWorkflowInput,
} from '@/lib/workflows/cloud-agent-workflow-input';
import { deviceSurfaceOf } from './device-step-origin';
import { deviceClearanceProgressId, deviceWithdrawnSummary } from './device-withdrawal';
import { writeDurableFrames } from '@/lib/workflows/steps/durable-stream-frames';

export interface CloudAgentDeviceClearance {
  decision: DeviceStepClearance['decision'] | 'none';
  reason: string | null;
  retryInMs: number;
  input: CloudAgentWorkflowInput;
}

// The reason travels on, so the tool loop can say it if the model asks for the device.
function withoutDeviceHost(
  input: CloudAgentWorkflowInput,
  device: DesktopHostDeclaration,
  reason: string,
): CloudAgentWorkflowInput {
  const processed = {
    ...input.processed,
    deviceWithdrawal: { deviceId: device.deviceId, deviceName: device.deviceName, reason },
  };
  delete processed.deviceHost;
  return parseCloudAgentWorkflowInput(JSON.parse(JSON.stringify({ ...input, processed })));
}

type DeviceTurn = Pick<ProcessedRequest, 'chatSurface' | 'deviceStepOrigin'>;

async function readDeviceClearance(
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

const UNCONFIRMED_DEVICE_REASON = 'This device could not be confirmed, so no step was sent to it.';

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

/**
 * Consults the device registry before a durable invocation may offer device
 * tools. A run outlives the request that declared the device, so pairing,
 * presence, capability and credential are read again here rather than trusted
 * from the header the turn started with.
 */
export async function clearCloudAgentDevice(
  rawInput: CloudAgentWorkflowInput,
  waitExhausted = false,
): Promise<CloudAgentDeviceClearance> {
  'use step';

  const input = parseCloudAgentWorkflowInput(rawInput);
  const declaration = input.processed.deviceHost;
  if (!declaration) return { decision: 'none', reason: null, retryInMs: 0, input };

  let clearance: DeviceStepClearance;
  try {
    clearance = await readDeviceClearance(getNeonDb(), input.userId, input.processed, declaration);
  } catch (error) {
    logger.warn(
      { error, runId: input.runId },
      '[cloud-agent] device registry unreadable; withdrawing device tools for this invocation',
    );
    return {
      decision: 'withdrawn',
      reason: UNCONFIRMED_DEVICE_REASON,
      retryInMs: 0,
      input: withoutDeviceHost(input, declaration, UNCONFIRMED_DEVICE_REASON),
    };
  }

  if (clearance.decision === 'ready') {
    return { decision: 'ready', reason: null, retryInMs: 0, input };
  }
  if (clearance.decision === 'wait' && !waitExhausted) {
    return {
      decision: 'wait',
      reason: clearance.reason,
      retryInMs: clearance.retryInMs,
      input,
    };
  }
  logger.warn(
    {
      runId: input.runId,
      reason: clearance.reason,
      capabilitySource: clearance.decision === 'withdrawn' ? clearance.capabilitySource : undefined,
    },
    '[cloud-agent] device withdrawn from the run; its steps are refused',
  );
  return {
    decision: 'withdrawn',
    reason: clearance.reason,
    retryInMs: 0,
    input: withoutDeviceHost(input, declaration, clearance.reason),
  };
}

export type DeviceClearanceNotice = 'waiting' | 'back' | 'withdrawn';

const MOBILE_APP_NAME = PRODUCT_NAMES.mobile;
const DESKTOP_APP_NAME = PRODUCT_NAMES.desktop;

function wakeInstruction(platform: string): string {
  const os = deviceOperatingSystem(platform);
  return os === 'ios' || os === 'android'
    ? `Open ${MOBILE_APP_NAME} on that device`
    : `Open ${DESKTOP_APP_NAME} on that computer`;
}

export function deviceClearanceCopy(
  notice: DeviceClearanceNotice,
  device: { deviceName: string; platform: string },
  reason: string | null,
  waitMinutes: number,
): { summary: string; detail?: string; status: 'running' | 'completed' | 'failed' } {
  const { deviceName } = device;
  switch (notice) {
    case 'waiting':
      return {
        summary: `Waiting for ${deviceName} to come online`,
        detail: `${reason ? `${reason} ` : ''}${wakeInstruction(device.platform)} to let the task carry on. If it is still offline after ${waitMinutes} minutes, the task continues without it.`,
        status: 'running',
      };
    case 'back':
      return { summary: `${deviceName} is online again`, status: 'completed' };
    case 'withdrawn':
      return {
        summary: deviceWithdrawnSummary(deviceName),
        ...(reason ? { detail: reason } : {}),
        status: 'failed',
      };
  }
}

export async function reportCloudAgentDeviceClearance(
  rawInput: CloudAgentWorkflowInput,
  notice: DeviceClearanceNotice,
  reason: string | null,
  waitMinutes: number,
): Promise<void> {
  'use step';

  const input = parseCloudAgentWorkflowInput(rawInput);
  const declaration = input.processed.deviceHost;
  if (!declaration) return;
  const db = getNeonDb();
  const snapshot = await getCloudAgentRun(db, {
    userId: input.userId,
    runId: input.runId,
    afterSequence: Number.MAX_SAFE_INTEGER,
    limit: 1,
  });
  const turnId = input.continuation?.eventTurnId ?? input.processed.requestId;
  const emitter = createAgentEventStreamEmitter({
    sessionId: input.continuation?.eventSessionId ?? input.processed.conversationId ?? turnId,
    turnId,
    responseModel: input.processed.requestedModel,
    initialSequence: (snapshot?.run.lastEventSequence ?? -1) + 1,
  });
  const emitted = emitter.emitWithEnvelope({
    type: 'progress-update',
    progressId: deviceClearanceProgressId(turnId, declaration.deviceId),
    ...deviceClearanceCopy(notice, declaration, reason, waitMinutes),
  });
  await appendCloudAgentEvent(db, {
    userId: input.userId,
    runId: input.runId,
    envelope: emitted.envelope,
  });
  await writeDurableFrames(input.runId, 'device-clearance', [emitted.sse]);
}
