import { execFile } from 'node:child_process';
import path from 'node:path';

const HELPER_NAME = 'agi-input';
/** Longer than the helper waits for macOS, so that its own answer is the one read. */
const REPLY_TIMEOUT_MS = 4_000;

function askHelper(): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      path.join(process.resourcesPath, HELPER_NAME),
      ['network'],
      { timeout: REPLY_TIMEOUT_MS },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}

/**
 * Whether macOS asks apps to spare this network: Low Data Mode is on, or it is
 * a phone's connection. Electron has no way to read that, so the bundled
 * helper does. An answer that does not come is a no, because an app that never
 * updates is worse than one that updates over a phone.
 */
export async function networkIsLowData(): Promise<boolean> {
  try {
    const answer = JSON.parse(await askHelper()) as Record<string, unknown>;
    return answer['constrained'] === true || answer['expensive'] === true;
  } catch (error) {
    console.warn('[auto-update] could not tell what this network costs:', error);
    return false;
  }
}
