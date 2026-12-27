/** A device whose steps a run may not send, and why. */
export interface DeviceWithdrawal {
  deviceId: string;
  deviceName: string;
  reason: string;
}

/** One line for each device of a turn, whether the wait for it or a refused step wrote it. */
export function deviceClearanceProgressId(turnId: string, deviceId: string): string {
  return `device-clearance:${turnId}:${deviceId}`;
}

export function deviceWithdrawnSummary(deviceName: string): string {
  return `Continuing without ${deviceName}`;
}

/** What the model reads instead of a result when it asks for a step on a withdrawn device. */
export function deviceStepWithdrawnMessage(withdrawal: DeviceWithdrawal): string {
  return (
    `${withdrawal.reason} Do not ask for another step on this device in this turn; ` +
    'tell the user why it could not be reached.'
  );
}
