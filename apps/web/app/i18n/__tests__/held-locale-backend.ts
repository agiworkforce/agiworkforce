import { resources } from '@agiworkforce/i18n';

type ReadCallback = (error: Error | null, data?: Record<string, unknown> | false) => void;

const held: Array<() => void> = [];

export const heldLocaleBackend = {
  type: 'backend' as const,
  init(): void {},
  read(language: string, namespace: string, callback: ReadCallback): void {
    held.push(() => {
      const bundle = (resources as Record<string, Record<string, Record<string, unknown>>>)[
        language
      ]?.[namespace];
      if (bundle) callback(null, bundle);
      else callback(new Error(`Unknown locale resource ${language}/${namespace}`), false);
    });
  },
};

export function heldLocaleReads(): number {
  return held.length;
}

export function releaseLocaleReads(): void {
  for (const release of held.splice(0)) release();
}

export async function flushMicrotasks(): Promise<void> {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
}
