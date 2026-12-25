import type { Session } from 'electron';

let port: string | null = null;

/** The port the AGI Code server is on, so every other web surface in this app can stay off it. */
export function setPrivatePort(origin: string | null): void {
  port = origin === null ? null : new URL(origin).port;
}

/**
 * By port alone, because any name can resolve to this computer. A page the app
 * shows could otherwise try ports until one answered as AGI Code.
 */
export function isPrivatePort(url: string): boolean {
  if (port === null) return false;
  try {
    return new URL(url).port === port;
  } catch {
    return false;
  }
}

/**
 * Watches the hosted page's requests only while there is a port to keep it
 * off, because every request passes through this process while it is watched.
 */
export function keepOffPrivatePort(target: Session): void {
  target.webRequest.onBeforeRequest(
    port === null ? null : (details, callback) => callback({ cancel: isPrivatePort(details.url) }),
  );
}
