import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsModal } from '@agiworkforce/ui';

import { AppearanceSection } from '../../sections/AppearanceSection';
import { GeneralSection } from '../../sections/GeneralSection';
import {
  HOSTED_SETTINGS_NAV_GROUPS,
  WEB_SETTINGS_NAV_FIELDS,
  WEB_SETTINGS_NAV_GROUPS,
} from '../web-settings-navigation';
import { StackedSettingsPane } from '../StackedSettingsPane';

type SettingsStoreModule = typeof import('@shared/stores/web-settings-store');

const mocks = vi.hoisted(() => ({ fetchPreferences: vi.fn() }));

vi.mock('@shared/hooks/useAppTheme', () => ({
  useAppTheme: () => ({ theme: 'dark', setTheme: vi.fn() }),
}));

vi.mock('@shared/stores/web-auth-store', async (importOriginal) => ({
  ...(await importOriginal()),
  useBillingStore: (selector: (state: unknown) => unknown) =>
    selector({
      initialized: true,
      user: {
        email: 'demo@example.com',
        name: 'Demo User',
        profile: { display_name: 'Demo User', preferred_name: 'Demo' },
      },
    }),
}));

vi.mock('@clerk/nextjs', () => ({
  useUser: () => ({ isLoaded: true, user: { fullName: 'Demo User', firstName: 'Demo' } }),
}));

vi.mock('@/app/settings/_lib/preferences-client', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchStoredPreferenceNamespace: mocks.fetchPreferences,
  refreshProfileConsumers: vi.fn(),
  saveDisplayName: vi.fn(),
  savePreferenceNamespace: vi.fn(),
}));

vi.mock('@shared/stores/model-store', async (importOriginal) => ({
  ...(await importOriginal()),
  useModelStore: (selector: (state: unknown) => unknown) =>
    selector({ selectedModelId: 'auto', setSelectedModel: vi.fn(), availableModels: [] }),
}));

vi.mock('@shared/stores/thinking-store', async (importOriginal) => ({
  ...(await importOriginal()),
  useThinkingStore: (selector: (state: unknown) => unknown) =>
    selector({ enabled: false, effort: 'medium', setEnabled: vi.fn(), setEffort: vi.fn() }),
}));

vi.mock('@shared/stores/web-settings-store', async (importOriginal) => {
  const actual = await importOriginal<SettingsStoreModule>();
  return {
    ACCENT_COLORS: actual.ACCENT_COLORS,
    useSettingsStore: (selector: (state: unknown) => unknown) =>
      selector({
        chatFont: 'default',
        setChatFont: vi.fn(),
        chatTextSize: 'default',
        setChatTextSize: vi.fn(),
        codeBlockWrap: false,
        setCodeBlockWrap: vi.fn(),
        motion: 'system',
        hiddenNavIds: [],
        setNavItemVisible: vi.fn(),
        setMotion: vi.fn(),
        accentColor: 'default',
        setAccentColor: vi.fn(),
        highContrast: false,
        setHighContrast: vi.fn(),
      }),
  };
});

vi.mock('@/lib/hooks/useTTS', async (importOriginal) => ({
  ...(await importOriginal()),
  useTTS: () => ({
    isSupported: false,
    voices: [],
    voiceUri: null,
    setVoiceUri: vi.fn(),
    speak: vi.fn(),
    stop: vi.fn(),
    isSpeaking: false,
  }),
}));

vi.mock('@/features/settings/components/LanguageSelector', () => ({
  LanguageSelector: () => null,
}));

vi.mock('@/features/settings/components/CustomCommandsSettings', () => ({
  CustomCommandsSettings: () => null,
}));

vi.mock('@/features/settings/components/MediaModelPreferenceRow', () => ({
  MediaModelPreferenceRow: () => null,
}));

vi.mock('@/features/chat/components/dialogs/KeyboardShortcutsDialog', () => ({
  KeyboardShortcutsDialog: () => null,
}));

function WebSettingsSearchHarness() {
  const [section, setSection] = useState('billing');
  return (
    <SettingsModal
      open
      onClose={vi.fn()}
      activeSection={section}
      onSectionChange={setSection}
      navGroups={WEB_SETTINGS_NAV_GROUPS}
      sectionContent={{
        general: (
          <StackedSettingsPane
            anchor={null}
            epoch={0}
            sections={[
              { key: 'general', heading: 'General', content: <GeneralSection /> },
              { key: 'appearance', heading: 'Appearance', content: <AppearanceSection /> },
            ]}
          />
        ),
        billing: <p>Billing content</p>,
      }}
    />
  );
}

function searchSettings(query: string): HTMLElement {
  fireEvent.change(screen.getByRole('searchbox', { name: 'Search settings' }), {
    target: { value: query },
  });
  return screen.getByRole('navigation', { name: 'Settings navigation' });
}

const MATCHED_FIELD_TESTID = 'settings-nav-matched-field';

function resultButtons(nav: HTMLElement): HTMLElement[] {
  return within(nav)
    .queryAllByRole('button')
    .filter((button) => button.getAttribute('aria-controls') === 'settings-pane');
}

function resultLabels(nav: HTMLElement): string[] {
  return resultButtons(nav).map((button) => {
    const label = button.cloneNode(true) as HTMLElement;
    label.querySelector(`[data-testid="${MATCHED_FIELD_TESTID}"]`)?.remove();
    return label.textContent ?? '';
  });
}

function matchedFields(nav: HTMLElement): Record<string, string | null> {
  return Object.fromEntries(
    resultButtons(nav).map((button, index) => [
      resultLabels(nav)[index],
      within(button).queryByTestId(MATCHED_FIELD_TESTID)?.textContent ?? null,
    ]),
  );
}

const GENERAL_FIELDS = WEB_SETTINGS_NAV_FIELDS.general ?? [];
const APPEARANCE_FIELDS = WEB_SETTINGS_NAV_FIELDS.appearance ?? [];

/** The General entry holds Appearance, so its search index holds both sections' controls. */
const GENERAL_ENTRY_FIELDS =
  WEB_SETTINGS_NAV_GROUPS.flatMap((group) => group.items).find((item) => item.key === 'general')
    ?.fields ?? [];

describe('web settings search reaches the chat font controls', () => {
  const SELECT_TOP = 900;
  const styles = document.createElement('style');
  styles.textContent = '.overflow-y-auto { overflow-y: auto }';
  const paneScrollTop = () =>
    screen.getAllByRole('combobox')[0]?.closest('.overflow-y-auto')?.scrollTop;

  beforeEach(() => {
    mocks.fetchPreferences.mockReset();
    mocks.fetchPreferences.mockResolvedValue({});
    document.head.append(styles);
    vi.spyOn(HTMLElement.prototype, 'scrollIntoView').mockImplementation(() => {});
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(3000);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return new DOMRect(0, this.tagName === 'SELECT' ? SELECT_TOP : 0, 0, 0);
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    styles.remove();
  });

  it.each([
    ['font', 'Chat font'],
    ['chat font', 'Chat font'],
    ['typeface', 'Chat font'],
    ['serif', 'Chat font'],
    ['dyslexia', 'Chat font'],
    ['text size', 'Chat text size'],
    ['Chat text size', 'Chat text size'],
    ['font size', 'Chat text size'],
  ])('"%s" lists General and selecting it focuses %s', (query, control) => {
    render(<WebSettingsSearchHarness />);
    const nav = searchSettings(query);

    expect(resultLabels(nav)).toEqual(['General']);
    expect(within(nav).queryByText('No matches.')).toBeNull();

    fireEvent.click(within(nav).getByRole('button', { name: 'General' }));

    const target = screen.getByRole('combobox', { name: control });
    expect(document.activeElement).toBe(target);
    expect(paneScrollTop()).toBe(SELECT_TOP);
  });

  it.each(['spend limit', 'spending limit', 'monthly limit'])(
    '"%s" lists Usage, where the monthly spend limit lives',
    (query) => {
      render(<WebSettingsSearchHarness />);
      const nav = searchSettings(query);

      expect(resultLabels(nav)).toEqual(['Usage']);
      expect(within(nav).queryByText('No matches.')).toBeNull();
    },
  );

  it('indexes the controls of both sections the General entry holds', () => {
    // Each folded section is also a field of its own, named like its heading, so
    // a search for the section reaches the heading and not only the entry.
    expect(GENERAL_ENTRY_FIELDS.map((field) => field.label)).toEqual([
      ...GENERAL_FIELDS.map((field) => field.label),
      'Appearance',
      ...APPEARANCE_FIELDS.map((field) => field.label),
      'Keyboard',
      'Keyboard shortcuts',
    ]);
  });

  it('indexes only controls the General section really renders', () => {
    render(<GeneralSection />);

    expect(GENERAL_FIELDS.map((field) => field.label)).toEqual(
      expect.arrayContaining(['Reasoning effort']),
    );
    expect(GENERAL_FIELDS.map((field) => field.label)).not.toContain('New chats start in');
    expect(screen.queryByLabelText('New chats start in')).toBeNull();
    const undrawn = GENERAL_FIELDS.map((field) => field.label).filter(
      (label) =>
        screen.queryAllByLabelText(label).length + screen.queryAllByText(label).length === 0,
    );
    // Without a model, a voice or the second read-aloud, their rows are not drawn.
    expect(undrawn).toEqual([
      'Default model',
      'Image model',
      'Video model',
      'Backup read-aloud voice',
      'Read-aloud speed',
    ]);
  });

  it('indexes only controls the Appearance section really renders', () => {
    render(<AppearanceSection />);

    expect(APPEARANCE_FIELDS.map((field) => field.label)).toEqual([
      'Theme',
      'Accent color',
      'Contrast',
      'Motion',
      'Chat font',
      'Chat text size',
      'Wrap long code lines',
      'Code theme',
    ]);
    for (const field of APPEARANCE_FIELDS) {
      expect(screen.getAllByLabelText(field.label).length).toBeGreaterThan(0);
    }
  });

  it.each([
    'appearance',
    'theme',
    'dark mode',
    'light mode',
    'accent',
    'contrast',
    'motion',
    'font',
    'text size',
    'code theme',
  ])('"%s" lists General, which holds Appearance', (query) => {
    render(<WebSettingsSearchHarness />);

    expect(resultLabels(searchSettings(query))).toEqual(['General']);
  });

  it('shows the matched control under its section, and describes the result with it', () => {
    render(<WebSettingsSearchHarness />);
    const nav = searchSettings('text size');

    expect(matchedFields(nav)).toEqual({ General: 'Chat text size' });
    expect(within(nav).getByRole('button', { name: 'General' })).toHaveAccessibleDescription(
      'Chat text size',
    );
  });

  it.each([
    ['lockdown', 'Capabilities', 'Lockdown mode'],
    ['delete account', 'Account', 'Delete account'],
    ['export', 'Privacy', 'Export data'],
    ['passkey', 'Account', 'Passkeys'],
    ['shared links', 'Privacy', 'Shared links'],
    ['archived', 'Privacy', 'Archived chats'],
    ['email', 'Account', 'Email'],
    ['display language', 'General', 'Display language'],
    ['default model', 'General', 'Default model'],
    ['break', 'Wellbeing', 'Break reminder'],
  ])('finds "%s" in %s, where it stands', (query, entry, control) => {
    render(<WebSettingsSearchHarness />);

    const found = matchedFields(searchSettings(query));
    expect(Object.keys(found)).toContain(entry);
    expect([control, null]).toContain(found[entry]);
  });

  it('goes to a row whose own control has another name', () => {
    render(<WebSettingsSearchHarness />);
    const scroll = vi.mocked(Element.prototype.getBoundingClientRect);
    const nav = searchSettings('open source');

    fireEvent.click(within(nav).getByRole('button', { name: 'General' }));

    const pane = document.getElementById('settings-pane') as HTMLElement;
    expect(scroll.mock.contexts).toContain(within(pane).getByText('Open source licenses'));
  });

  it('shows no matched control when the section itself is what matched', () => {
    render(<WebSettingsSearchHarness />);

    expect(matchedFields(searchSettings('profile'))).toEqual({ General: null });
    expect(matchedFields(searchSettings('invoice'))).toEqual({ Billing: null });
  });

  it('matches where a word starts, so "voice" does not list the invoices in Billing', () => {
    render(<WebSettingsSearchHarness />);

    expect(resultLabels(searchSettings('voice'))).toEqual(['General', 'Capabilities', 'Privacy']);
    expect(resultLabels(searchSettings('invoice'))).toEqual(['Billing']);
  });

  it('matches inside a word only when no word starts that way', () => {
    render(<WebSettingsSearchHarness />);

    expect(resultLabels(searchSettings('nvoice'))).toEqual(['Billing']);
  });

  it('lists each section that holds a matching control, one best match per section', () => {
    render(<WebSettingsSearchHarness />);

    expect(matchedFields(searchSettings('motion'))).toEqual({ General: 'Motion' });
    expect(resultLabels(searchSettings('remo'))).toEqual([]);
    expect(matchedFields(searchSettings('language'))).toEqual({
      General: 'Display language',
      Personalization: 'Response language',
      Capabilities: 'Language',
    });
  });

  it('finds the desktop controls only where there is a desktop shell', () => {
    function HostedHarness() {
      const [section, setSection] = useState('billing');
      return (
        <SettingsModal
          open
          onClose={vi.fn()}
          activeSection={section}
          onSectionChange={setSection}
          navGroups={HOSTED_SETTINGS_NAV_GROUPS}
          sectionContent={{ billing: <p>Billing content</p> }}
        />
      );
    }
    render(<HostedHarness />);

    expect(matchedFields(searchSettings('remo'))).toEqual({ Capabilities: 'Remote Control' });
    expect(matchedFields(searchSettings('launch at login'))).toEqual({
      General: 'Run on startup',
    });
    for (const query of [
      'quick write',
      'clean up dictation',
      'words to recognize',
      'writing model',
      'read the window',
      'mute other audio',
      'never types into',
      'list of requests',
    ]) {
      expect(matchedFields(searchSettings(query)), query).toEqual({ General: 'Write anywhere' });
    }
  });

  it('keeps the desktop-only controls out of the browser index', () => {
    render(<WebSettingsSearchHarness />);

    expect(resultLabels(searchSettings('launch at login'))).toEqual([]);
    expect(resultLabels(searchSettings('remote control'))).toEqual([]);
  });

  it('leaves searches for other settings as they were', () => {
    render(<WebSettingsSearchHarness />);

    expect(resultLabels(searchSettings('custom instructions'))).toEqual(['Personalization']);
    expect(resultLabels(searchSettings('profile'))).toEqual(['General']);
    expect(resultLabels(searchSettings('invoice'))).toEqual(['Billing']);
    expect(resultLabels(searchSettings('dictation'))).toEqual(['Capabilities']);
    expect(resultLabels(searchSettings('remember'))).toEqual(['Personalization']);
    expect(resultLabels(searchSettings('memory'))).toEqual(['Personalization']);
    expect(resultLabels(searchSettings('referral link'))).toEqual(['Billing']);

    const nav = searchSettings('no such setting');
    expect(resultLabels(nav)).toEqual([]);
    expect(within(nav).getByText('No matches.')).toBeTruthy();
  });

  it('moves focus to no control for a query that names the section rather than a control', () => {
    render(<WebSettingsSearchHarness />);
    const nav = searchSettings('profile');

    fireEvent.click(within(nav).getByRole('button', { name: 'General' }));

    expect(screen.getByRole('combobox', { name: 'Reasoning effort' })).toBeTruthy();
    expect(document.activeElement?.tagName).not.toBe('SELECT');
    expect(paneScrollTop()).toBe(0);
  });

  it('moves focus to no control when General is picked without a search', () => {
    render(<WebSettingsSearchHarness />);
    const nav = screen.getByRole('navigation', { name: 'Settings navigation' });

    fireEvent.click(within(nav).getByRole('button', { name: 'General' }));

    expect(screen.getAllByRole('combobox').length).toBeGreaterThan(0);
    expect(document.activeElement?.tagName).not.toBe('SELECT');
    expect(paneScrollTop()).toBe(0);
  });
});
