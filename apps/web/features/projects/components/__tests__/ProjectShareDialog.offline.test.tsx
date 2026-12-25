import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { onlineManager } from '@tanstack/react-query';

vi.mock('@shared/lib/get-auth-token', () => ({ getAuthToken: vi.fn(async () => null) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { QueryProvider, queryClient } from '@shared/stores/query-client';
import { ProjectShareDialog } from '../ProjectShareDialog';

beforeEach(() => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  onlineManager.setOnline(false);
});

afterEach(() => {
  onlineManager.setOnline(true);
  queryClient.clear();
  vi.restoreAllMocks();
});

describe('ProjectShareDialog offline', () => {
  it('says the connection is gone instead of calling the project private', async () => {
    render(
      <QueryProvider>
        <ProjectShareDialog
          open
          onOpenChange={vi.fn()}
          projectId="project-1"
          projectName="Roadmap"
          isOwner
        />
      </QueryProvider>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('You appear to be offline.');
    expect(screen.queryByText(/Switch to a team workspace/)).toBeNull();
  });
});
