import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  createCloudMemoryFixture,
  getCloudMemoryFixtureSession,
} from '@/features/memory/__tests__/CloudMemoryFixture';

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  useSessionSnapshot: () => getCloudMemoryFixtureSession,
  useReadonlyIdentityLifetime: () => () => {
    const session = getCloudMemoryFixtureSession();
    return { isCurrent: () => session?.isCurrent() === true };
  },
}));

import { ProjectMemoryPanel } from '../ProjectMemoryPanel';

const UNAVAILABLE = 'Cloud memory is unavailable until your account and workspace are ready.';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

let cloud: ReturnType<typeof createCloudMemoryFixture>;
let workspacesReply: () => Promise<Response>;

beforeEach(() => {
  cloud = createCloudMemoryFixture({ admitted: false });
  workspacesReply = async () => {
    throw new TypeError('Failed to fetch');
  };
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input) => {
      if (String(input).startsWith('/api/memory?')) {
        return json({
          memories: [
            {
              id: 'fact-1',
              content: 'Targets the EU market.',
              projectId: 'project-1',
              category: null,
              source: 'web',
              createdAt: '2026-10-01',
              updatedAt: '2026-10-01',
            },
          ],
          hasMore: false,
        });
      }
      return workspacesReply();
    }),
  );
});

afterEach(() => {
  cloud.retire();
  vi.unstubAllGlobals();
});

function renderPanel() {
  return render(<ProjectMemoryPanel projectId="project-1" projectName="Launch" />, {
    wrapper: cloud.wrapper,
  });
}

describe('project memory opened before the workspace could be read', () => {
  it('loads by itself once the connection is back', async () => {
    renderPanel();
    await screen.findByText(UNAVAILABLE);
    workspacesReply = async () => json(cloud.data);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
    expect(await screen.findByText('Targets the EU market.')).toBeInTheDocument();
    expect(screen.queryByText(UNAVAILABLE)).toBeNull();
  });

  it('loads on the next opening when the connection came back while it was closed', async () => {
    const view = renderPanel();
    await screen.findByText(UNAVAILABLE);
    view.unmount();
    workspacesReply = async () => json(cloud.data);
    window.dispatchEvent(new Event('online'));
    renderPanel();
    expect(await screen.findByText('Targets the EU market.')).toBeInTheDocument();
  });

  it('offers another try after a failure that left the browser online', async () => {
    const user = userEvent.setup();
    workspacesReply = async () => json({}, 503);
    renderPanel();
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument(),
    );
    workspacesReply = async () => json(cloud.data);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Targets the EU market.')).toBeInTheDocument();
  });

  it('says it is loading, with nothing to press, while the first read runs', () => {
    workspacesReply = () => new Promise(() => undefined);
    renderPanel();
    expect(screen.getByRole('status')).toHaveTextContent('Loading project memories');
    expect(screen.queryByRole('button')).toBeNull();
  });
});

type ImportedModule0 = typeof import('@/lib/identity/useSessionSnapshot');
