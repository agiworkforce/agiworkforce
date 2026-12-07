import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/runtimeEnvironment', () => ({
  isTauri: true,
  isTestEnvironment: true,
  isDesktopUiDevLocal: false,
  supportsLocalAppMode: true,
  isCloudWeb: false,
}));

vi.mock('sonner', () => ({
  toast: { info: vi.fn(), error: vi.fn() },
}));

import { useAppModeStore } from '../appModeStore';

// DESKTOP-CLOUD-MODE-SPEC-VS-REALITY-01 recorded that migrate() reset a stored
// `cloud` mode to `local`, so a person who chose Cloud always came back to Local.
describe('a stored Cloud mode on a build that also supports Local', () => {
  beforeEach(() => {
    localStorage.clear();
    useAppModeStore.setState({ mode: 'local', hasOnboarded: false, hasSelectedMode: false });
  });

  it.each([2, 3])('survives rehydration from a version %i record', async (version) => {
    localStorage.setItem(
      'app-mode-store',
      JSON.stringify({ version, state: { mode: 'cloud', hasSelectedMode: true } }),
    );

    await useAppModeStore.persist.rehydrate();

    expect(useAppModeStore.getState().mode).toBe('cloud');
    expect(useAppModeStore.getState().hasSelectedMode).toBe(true);
  });

  it('falls back to Local for a mode this build does not know', async () => {
    localStorage.setItem(
      'app-mode-store',
      JSON.stringify({ version: 3, state: { mode: 'managed', hasSelectedMode: true } }),
    );

    await useAppModeStore.persist.rehydrate();

    expect(useAppModeStore.getState().mode).toBe('local');
  });

  it('writes the chosen Cloud mode back so the next launch opens in it', () => {
    useAppModeStore.getState().setMode('cloud');

    const stored = JSON.parse(localStorage.getItem('app-mode-store') ?? '{}') as {
      state?: { mode?: string };
    };
    expect(stored.state?.mode).toBe('cloud');
  });
});
