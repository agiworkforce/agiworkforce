import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDirectoryAdapter } from '../hooks/useDirectoryAdapter';

type SkillsDirectoryModule = typeof import('../services/skills-directory');

const catalog = vi.hoisted(() => ({ resolve: (_skills: unknown[]) => {} }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

vi.mock('../services/skills-directory', async (importOriginal) => ({
  ...(await importOriginal<SkillsDirectoryModule>()),
  fetchSkillCatalog: () =>
    new Promise((resolve) => {
      catalog.resolve = resolve;
    }),
  fetchInstalledSkillNames: () => Promise.resolve(new Set<string>()),
}));

afterEach(() => vi.unstubAllGlobals());

describe('useDirectoryAdapter skills', () => {
  it('ends its loading mark when the account may write skills only once the list is on its way', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    const { result, rerender } = renderHook(
      ({ label }: { label?: string }) =>
        useDirectoryAdapter(label ? { createSkillLabel: label } : {}),
      { initialProps: {} as { label?: string } },
    );

    act(() => void result.current.loadSection?.('skills'));
    await waitFor(() => expect(result.current.skills?.loading).toBe(true));
    rerender({ label: 'New skill' });
    await act(async () => catalog.resolve([]));

    await waitFor(() => expect(result.current.skills?.loading).toBeFalsy());
    expect(result.current.skills?.createLabel).toBe('New skill');
  });
});
