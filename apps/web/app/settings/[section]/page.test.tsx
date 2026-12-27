// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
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

import SettingsSectionPage, { generateMetadata } from './page';

const at = (section: string) => ({ params: Promise.resolve({ section }) });
const open = async (section: string) => render(await SettingsSectionPage(at(section)));

afterEach(cleanup);

describe('/settings/<section>', () => {
  it('opens the section a web settings pane exists for', async () => {
    await open('billing');
    expect((await screen.findByTestId('redirect')).getAttribute('data-section')).toBe('billing');
  });

  it('opens Settings on General for a section that only exists on desktop, not the not-found page', async () => {
    await open('developer');
    expect((await screen.findByTestId('redirect')).getAttribute('data-section')).toBe('general');
  });

  it('keeps the not-found page for a name that is no section anywhere', async () => {
    await expect(open('not-a-section')).rejects.toThrow('NEXT_NOT_FOUND');
    expect(screen.queryByTestId('redirect')).toBeNull();
  });

  it('leaves the title of a name that is no section to the not-found page', async () => {
    await expect(generateMetadata(at('not-a-section'))).rejects.toThrow('NEXT_NOT_FOUND');
    expect((await generateMetadata(at('billing'))).title).toEqual({ absolute: 'Settings | AGI' });
  });

  it('opens the Plugins pane address for skills and connectors', async () => {
    await open('connectors');
    expect((await screen.findByTestId('redirect')).getAttribute('data-section')).toBe('connectors');
  });
});
