import type { BrowserWindow, MessageBoxOptions, MessageBoxReturnValue } from 'electron';
import {
  configureDeviceStepQuestions,
  DeviceStepEnded,
  deviceStepsAsking,
  deviceStepSignal,
  whileDeviceStepAsks,
} from './deviceStepRuns';
import { showNativeMessage } from './nativeSurface';

let openPrompts = 0;
let announce: (open: boolean, stepIds: string[]) => void = () => undefined;

export function configureDevicePrompts(onChange: (open: boolean, stepIds: string[]) => void): void {
  announce = onChange;
  configureDeviceStepQuestions(changed);
}

function changed(): void {
  announce(openPrompts > 0, deviceStepsAsking());
}

/** Closes without an answer, and throws, when the step it asks for is ended meanwhile. */
export async function showDevicePrompt(
  window: BrowserWindow | null,
  options: MessageBoxOptions,
): Promise<MessageBoxReturnValue> {
  const signal = options.signal ?? deviceStepSignal();
  if (signal?.aborted) throw new DeviceStepEnded();
  openPrompts += 1;
  if (openPrompts === 1) changed();
  try {
    const result = await whileDeviceStepAsks(
      showNativeMessage(window, signal ? { ...options, signal } : options),
    );
    if (signal?.aborted) throw new DeviceStepEnded();
    return result;
  } finally {
    openPrompts -= 1;
    if (openPrompts === 0) changed();
  }
}
