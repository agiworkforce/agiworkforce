import type { ReactElement } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { baseInitOptions } from '@agiworkforce/i18n';
import type { HomeStarterRequirement } from '@agiworkforce/unified-chat';
import { buildSettingsBrowseHash } from '@/features/directory';

const mocks = vi.hoisted(() => ({
  eligibility: {
    settled: true,
    granted: new Set<string>(),
  },
  openSettings: vi.fn(),
}));

type EligibilityModule = typeof import('@features/chat/hooks/use-home-starter-eligibility');
vi.mock('@features/chat/hooks/use-home-starter-eligibility', async (importOriginal) => ({
  ...(await importOriginal<EligibilityModule>()),
  useHomeStarterEligibility: () => ({
    settled: mocks.eligibility.settled,
    isEligible: (requirement: HomeStarterRequirement) => mocks.eligibility.granted.has(requirement),
  }),
}));

type SettingsModalProviderModule =
  typeof import('@/features/settings/components/SettingsModalProvider');
vi.mock('@/features/settings/components/SettingsModalProvider', async (importOriginal) => ({
  ...(await importOriginal<SettingsModalProviderModule>()),
  useSettingsModal: () => ({
    isOpen: false,
    openSettings: mocks.openSettings,
    closeSettings: () => undefined,
  }),
}));

import { COMPOSER_NOTICE_WAIT_MS, HomeStarters, type HomeStartersLayout } from '../HomeStarters';

function renderWithLocale(ui: ReactElement, lng = 'en') {
  const instance = createInstance();
  void instance.use(initReactI18next).init({ ...baseInitOptions, lng });
  return render(<I18nextProvider i18n={instance}>{ui}</I18nextProvider>);
}

function renderStarters(layout: HomeStartersLayout = 'list') {
  const onPrefill = vi.fn();
  const onRequest = vi.fn();
  renderWithLocale(
    <HomeStarters
      layout={layout}
      isFreeTrial
      hostCanGenerateImage
      onPrefill={onPrefill}
      onRequest={onRequest}
    />,
  );
  return { onPrefill, onRequest };
}

function labels(): string[] {
  return within(screen.getByRole('list', { name: 'Suggestions' }))
    .getAllByRole('button')
    .map((button) => button.textContent ?? '');
}

describe('HomeStarters', () => {
  beforeEach(() => {
    mocks.eligibility.settled = true;
    mocks.eligibility.granted = new Set();
    mocks.openSettings.mockClear();
    window.location.hash = '';
  });

  it('shows the free shape: Write, Connect, Summarize when an app can be connected', () => {
    mocks.eligibility.granted = new Set(['connectableApps']);
    renderStarters();
    expect(labels()).toEqual(['Help me write', 'Connect your apps', 'Summarize a file']);
  });

  it('shows Write, Summarize, Explain when no app can be connected', () => {
    renderStarters();
    expect(labels()).toEqual(['Help me write', 'Summarize a file', 'Explain a topic']);
  });

  it('shows Create image first on a paid shape', () => {
    mocks.eligibility.granted = new Set(['imageGeneration', 'connectableApps']);
    renderStarters();
    expect(labels()).toEqual(['Create image', 'Help me write', 'Connect your apps']);
  });

  it('renders touching rows on a phone and pills on a wide screen from the same list', () => {
    const phone = renderWithLocale(
      <HomeStarters
        layout="list"
        isFreeTrial
        hostCanGenerateImage
        onPrefill={vi.fn()}
        onRequest={vi.fn()}
      />,
    );
    const rowClass = screen.getAllByRole('button')[0]!.className;
    expect(rowClass).toContain('min-h-11');
    expect(rowClass).toContain('w-full');
    expect(rowClass).not.toContain('border');
    phone.unmount();

    renderStarters('pills');
    const pillClass = screen.getAllByRole('button')[0]!.className;
    expect(pillClass).toContain('rounded-full');
    expect(pillClass).toContain('border-[var(--chat-border)]');
    expect(pillClass).toContain('h-9');
    expect(pillClass).toContain('pointer-coarse:min-h-11');
  });

  it('names the list and each row by its visible label, with the icons hidden', () => {
    renderStarters();
    const list = screen.getByRole('list', { name: 'Suggestions' });
    for (const button of within(list).getAllByRole('button')) {
      expect(button).toHaveAccessibleName(button.textContent ?? '');
      expect(button.querySelector('[aria-hidden="true"]')).not.toBeNull();
    }
  });

  it('puts the prompt in the composer for Help me write and Explain, keeping the trailing space', () => {
    const { onPrefill, onRequest } = renderStarters();
    fireEvent.click(screen.getByRole('button', { name: 'Help me write' }));
    fireEvent.click(screen.getByRole('button', { name: 'Explain a topic' }));
    expect(onPrefill.mock.calls).toEqual([['Help me write '], ['Explain ']]);
    expect(onRequest).not.toHaveBeenCalled();
  });

  it('asks the composer to open the file chooser for Summarize a file', () => {
    const { onPrefill, onRequest } = renderStarters();
    fireEvent.click(screen.getByRole('button', { name: 'Summarize a file' }));
    expect(onRequest).toHaveBeenCalledExactlyOnceWith('attach');
    expect(onPrefill).not.toHaveBeenCalled();
  });

  it('asks the composer for image mode for Create image', () => {
    mocks.eligibility.granted = new Set(['imageGeneration']);
    const { onPrefill, onRequest } = renderStarters();
    fireEvent.click(screen.getByRole('button', { name: 'Create image' }));
    expect(onRequest).toHaveBeenCalledExactlyOnceWith('image');
    expect(onPrefill).not.toHaveBeenCalled();
  });

  it('opens Settings at Connectors without choosing a connector', () => {
    mocks.eligibility.granted = new Set(['connectableApps']);
    const { onPrefill, onRequest } = renderStarters();
    fireEvent.click(screen.getByRole('button', { name: 'Connect your apps' }));
    expect(window.location.hash).toBe(buildSettingsBrowseHash('connectors'));
    expect(mocks.openSettings).toHaveBeenCalledExactlyOnceWith('connectors');
    expect(onPrefill).not.toHaveBeenCalled();
    expect(onRequest).not.toHaveBeenCalled();
  });

  it('reserves the height with hidden rows until the plan and connectors have both settled', () => {
    mocks.eligibility.settled = false;
    renderStarters();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Suggestions' })).toBeNull();
    const reserved = document.querySelector('ul[aria-hidden="true"]');
    expect(reserved).not.toBeNull();
    expect(reserved!.className).toContain('invisible');
    expect(reserved!.querySelectorAll('li')).toHaveLength(3);
  });

  it('keeps the reserved height hidden until the composer notices have settled, then shows the rows in it', () => {
    const props = {
      layout: 'list' as const,
      isFreeTrial: true,
      hostCanGenerateImage: true,
      onPrefill: vi.fn(),
      onRequest: vi.fn(),
    };
    const instance = createInstance();
    void instance.use(initReactI18next).init({ ...baseInitOptions, lng: 'en' });
    const at = (composerNoticesSettled: boolean) => (
      <I18nextProvider i18n={instance}>
        <HomeStarters {...props} composerNoticesSettled={composerNoticesSettled} />
      </I18nextProvider>
    );
    const view = render(at(false));
    expect(screen.queryByRole('list', { name: 'Suggestions' })).toBeNull();
    const reserved = document.querySelector('ul[aria-hidden="true"]');
    expect(reserved!.className).toContain('invisible');
    expect(reserved!.querySelectorAll('li')).toHaveLength(3);

    view.rerender(at(true));
    expect(labels()).toEqual(['Help me write', 'Summarize a file', 'Explain a topic']);
    expect(document.querySelector('ul[aria-hidden="true"]')).toBeNull();
  });

  it('shows the rows once the notice wait runs out, so a read that never answers cannot hide them', () => {
    vi.useFakeTimers();
    try {
      const instance = createInstance();
      void instance.use(initReactI18next).init({ ...baseInitOptions, lng: 'en' });
      render(
        <I18nextProvider i18n={instance}>
          <HomeStarters
            layout="list"
            isFreeTrial
            hostCanGenerateImage
            onPrefill={vi.fn()}
            onRequest={vi.fn()}
            composerNoticesSettled={false}
          />
        </I18nextProvider>,
      );
      expect(screen.queryByRole('list', { name: 'Suggestions' })).toBeNull();

      act(() => {
        vi.advanceTimersByTime(COMPOSER_NOTICE_WAIT_MS - 1);
      });
      expect(screen.queryByRole('list', { name: 'Suggestions' })).toBeNull();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(labels()).toEqual(['Help me write', 'Summarize a file', 'Explain a topic']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps its place, out of sight and out of reach, while it is held', () => {
    renderWithLocale(
      <HomeStarters
        layout="pills"
        isFreeTrial
        hostCanGenerateImage
        onPrefill={vi.fn()}
        onRequest={vi.fn()}
        held
      />,
    );
    const list = document.querySelector('ul')!;
    expect(list).toHaveClass('invisible', 'mt-4');
    expect(list).toHaveAttribute('aria-hidden', 'true');
    expect(list.querySelectorAll('li')).toHaveLength(3);
  });

  it('fades in by opacity only and not at all under reduced motion', () => {
    renderStarters();
    const classes = screen.getByRole('list', { name: 'Suggestions' }).className;
    expect(classes).toContain('motion-safe:animate-in');
    expect(classes).toContain('motion-safe:fade-in');
    expect(classes).not.toContain('slide');
  });

  it('is translated: Arabic shows its own labels and prompt', () => {
    const onPrefill = vi.fn();
    renderWithLocale(
      <HomeStarters
        layout="list"
        isFreeTrial
        hostCanGenerateImage
        onPrefill={onPrefill}
        onRequest={vi.fn()}
      />,
      'ar',
    );
    const [first] = screen.getAllByRole('button');
    expect(first!.textContent).not.toBe('Help me write');
    fireEvent.click(first!);
    expect(onPrefill.mock.calls[0]![0]).not.toBe('Help me write ');
    expect(onPrefill.mock.calls[0]![0].length).toBeGreaterThan(0);
  });
});
