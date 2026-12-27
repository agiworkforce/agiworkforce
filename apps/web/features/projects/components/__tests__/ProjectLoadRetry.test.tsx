import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@shared/lib/get-auth-token', () => ({ getAuthToken: async () => 'token' }));
type IdentityClientModule = typeof import('@/lib/identity/client');
vi.mock('@/lib/identity/client', async (importOriginal) => {
  const session = { isLoaded: true, isSignedIn: true, getToken: async () => 'token' };
  return {
    ...(await importOriginal<IdentityClientModule>()),
    useSession: () => session,
  };
});

import { KnowledgeFilesPanel } from '../KnowledgeFilesPanel';
import { ProjectArtifactsPanel } from '../ProjectArtifactsPanel';
import { ProjectWorkPanel } from '../ProjectWorkPanel';
import { useBillingStore } from '@shared/stores/web-auth-store';

const PROJECT = '44444444-4444-4444-8444-444444444444';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const fetchImpl = vi.fn<typeof fetch>();

const PANELS: [string, ReactElement, unknown, string][] = [
  [
    'knowledge files',
    <KnowledgeFilesPanel projectId={PROJECT} />,
    { files: [] },
    'No knowledge files yet',
  ],
  [
    'artifacts',
    <ProjectArtifactsPanel projectId={PROJECT} projectName="Launch" />,
    { artifacts: [] },
    'No artifacts yet',
  ],
  [
    'tasks',
    <ProjectWorkPanel projectId={PROJECT} projectName="Launch" />,
    { runs: [] },
    'No tasks yet',
  ],
];

let subscription: ReturnType<typeof useBillingStore.getState>['subscription'];

beforeEach(() => {
  subscription = useBillingStore.getState().subscription;
  useBillingStore.setState({
    subscription: {
      tier: 'premium',
      display_name: 'Premium',
      status: 'active',
      current_period_end: null,
      plan_name: 'Premium',
    },
  });
  fetchImpl.mockReset();
  vi.stubGlobal('fetch', fetchImpl);
});

afterEach(() => {
  useBillingStore.setState({ subscription });
  vi.unstubAllGlobals();
});

describe('a project list that could not be loaded', () => {
  it.each(PANELS)('loads the %s again from its own button', async (_name, panel, body, loaded) => {
    const user = userEvent.setup();
    fetchImpl.mockRejectedValue(new TypeError('Failed to fetch'));
    render(panel);
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    fetchImpl.mockImplementation(async () => json(body));
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText(loaded)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});
