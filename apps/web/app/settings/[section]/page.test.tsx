// @vitest-environment jsdom
import { Component, Suspense, type ReactNode } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('@/features/settings/components/SettingsModalRedirect', () => ({
  SettingsModalRedirect: ({ section }: { section: string }) => (
    <div data-testid="redirect" data-section={section} />
  ),
}));

import SettingsSectionPage from './page';

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? <p>not found</p> : this.props.children;
  }
}

async function open(section: string) {
  const params = Promise.resolve({ section });
  await act(async () => {
    render(
      <Boundary>
        <Suspense fallback={<p>loading</p>}>
          <SettingsSectionPage params={params} />
        </Suspense>
      </Boundary>,
    );
  });
}

afterEach(cleanup);

describe('/settings/<section>', () => {
  it('opens the section a web settings pane exists for', async () => {
    await open('billing');
    expect((await screen.findByTestId('redirect')).getAttribute('data-section')).toBe('billing');
  });

  it('opens Settings on General for a section that only exists on desktop, not the not-found page', async () => {
    await open('developer');
    expect((await screen.findByTestId('redirect')).getAttribute('data-section')).toBe('general');
    expect(screen.queryByText('not found')).toBeNull();
  });

  it('keeps the not-found page for a name that is no section anywhere', async () => {
    await open('not-a-section');
    expect(await screen.findByText('not found')).toBeTruthy();
    expect(screen.queryByTestId('redirect')).toBeNull();
  });

  it('opens the Plugins pane address for skills and connectors', async () => {
    await open('connectors');
    expect((await screen.findByTestId('redirect')).getAttribute('data-section')).toBe('connectors');
  });
});
