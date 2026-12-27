import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

type WorkspacesModule = typeof import('@/features/workspaces/hooks/use-workspaces');
vi.mock('@/features/workspaces/hooks/use-workspaces', async (importOriginal) => ({
  ...(await importOriginal<WorkspacesModule>()),
  useAccountWorkspaces: () => ({ data: undefined }),
}));

import { GreetingBanner } from './GreetingBanner';

describe('GreetingBanner', () => {
  it('asks the same plain question at every hour, without a name', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      for (const hour of [3, 9, 15, 23]) {
        vi.setSystemTime(new Date(2026, 0, 3, hour));
        const view = render(<GreetingBanner showWorkspace />);
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
          /^What do you want to get done\?$/,
        );
        view.unmount();
      }
    } finally {
      vi.useRealTimers();
    }
  });
});
