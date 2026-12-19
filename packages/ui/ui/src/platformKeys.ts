import { useSyncExternalStore } from 'react';

interface UserAgentDataLike {
  platform?: string;
}

function detectIsApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false;

  const uaData = (navigator as Navigator & { userAgentData?: UserAgentDataLike }).userAgentData;
  if (typeof uaData?.platform === 'string' && uaData.platform.length > 0) {
    return /mac/i.test(uaData.platform);
  }

  const legacy = navigator.platform;
  if (typeof legacy === 'string' && legacy.length > 0) {
    return /mac|iphone|ipad|ipod/i.test(legacy);
  }

  return /mac|iphone|ipad|ipod/i.test(navigator.userAgent ?? '');
}

export function isApplePlatform(): boolean {
  return detectIsApplePlatform();
}

const subscribeToPlatform = () => () => {};
const readUnknownPlatform = (): null => null;

// The server cannot know the reader's keyboard (Node's own `navigator` names
// the host OS), so the server render and the hydrating render both get null.
export function useApplePlatform(): boolean | null {
  return useSyncExternalStore(subscribeToPlatform, detectIsApplePlatform, readUnknownPlatform);
}

export function primaryModifierLabel(): string {
  return detectIsApplePlatform() ? '⌘' : 'Ctrl';
}

export function shortcutLabel(key: string): string {
  return detectIsApplePlatform() ? `⌘${key.toUpperCase()}` : `Ctrl+${key.toUpperCase()}`;
}
