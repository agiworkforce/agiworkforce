import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import '@/app/i18n/index';
import { saveDisplayName, savePreferenceNamespace } from '@/app/settings/_lib/preferences-client';
import { GeneralSection } from './GeneralSection';
import { useCloudSettingsSyncStatusStore } from '@/features/settings/lib/cloud-settings-sync-status';
import { COMPOSER_FOLLOW_UP_INVERT_SHORTCUT, formatShortcutKeys } from '@agiworkforce/unified-chat';
import { safePlatform } from '@shared/utils/browser-utils';
import { AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS } from '@agiworkforce/compliance';
import { listAutoModelKeys } from '@agiworkforce/routing';
import {
  EFFORT_LABEL,
  clampEffortToEntitlement,
  getDefaultModelFor,
  getEffortLadder,
  getModelReasoning,
  getModels,
  isAlwaysOnReasoningModel,
  resolveThinkingSendPolicy,
  type Effort,
} from '@agiworkforce/types';
import { getLastPick, resetLastPickedModelForTest } from '@features/chat/lib/last-picked-model';

type DefaultModelPreferenceModule = typeof import('@features/chat/lib/default-model-preference');
type SettingsStoreModule = typeof import('@shared/stores/web-settings-store');

const mocks = vi.hoisted(() => ({
  fetchPreferences: vi.fn(),
  setFollowUpBehavior: vi.fn(),
  settings: {
    followUpBehavior: 'queue' as 'queue' | 'steer',
  },
  selectedModelId: 'auto',
  setEffort: vi.fn(),
  thinking: { enabled: false, effort: 'medium' } as {
    enabled: boolean | null;
    effort: string | null;
  },
  subscription: null as { tier: string } | null,
  availableModels: [] as Array<Record<string, unknown>>,
  saveDefault: vi.fn(async () => undefined),
  tts: {
    isSupported: false,
    voices: [] as Array<{ voiceURI: string; name: string; lang: string }>,
  },
}));

const serverVoice = vi.hoisted(() => ({ served: true }));
vi.mock('@/lib/voice/server-read-aloud', () => ({
  serverReadAloudServed: () => serverVoice.served,
}));
vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (state: unknown) => unknown) =>
    selector({
      initialized: true,
      subscription: mocks.subscription,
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

vi.mock('@shared/stores/model-store', () => ({
  useModelStore: (selector: (state: unknown) => unknown) =>
    selector({
      selectedModelId: mocks.selectedModelId,
      setSelectedModel: vi.fn(),
      availableModels: mocks.availableModels,
    }),
}));

vi.mock('@features/chat/lib/default-model-preference', async (importOriginal) => ({
  ...(await importOriginal<DefaultModelPreferenceModule>()),
  useKnownPlanTier: () => 'max',
  useDefaultModelPreference: () => ({
    modelId: null,
    status: 'ready',
    error: null,
    saving: false,
    save: mocks.saveDefault,
    retry: () => undefined,
  }),
}));

vi.mock('@shared/stores/thinking-store', () => ({
  useThinkingStore: (selector: (state: unknown) => unknown) =>
    selector({ ...mocks.thinking, setEnabled: vi.fn(), setEffort: mocks.setEffort }),
}));

vi.mock('@shared/stores/web-settings-store', async (importOriginal) => {
  const actual = await importOriginal<SettingsStoreModule>();
  return {
    ...actual,
    useSettingsStore: (selector: (state: unknown) => unknown) =>
      selector({
        hiddenNavIds: [],
        setNavItemVisible: vi.fn(),
        sendWithEnter: true,
        setSendWithEnter: vi.fn(),
        followUpBehavior: mocks.settings.followUpBehavior,
        setFollowUpBehavior: mocks.setFollowUpBehavior,
      }),
  };
});

vi.mock('@/lib/hooks/useTTS', () => ({
  useTTS: () => ({
    isSupported: mocks.tts.isSupported,
    voices: mocks.tts.voices,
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

describe('GeneralSection preference hydration', () => {
  beforeEach(() => {
    mocks.fetchPreferences.mockReset();
    mocks.fetchPreferences.mockResolvedValue({});
    mocks.tts.isSupported = false;
    mocks.tts.voices = [];
  });

  it('titles the section on phones like every other section, and only there', () => {
    render(<GeneralSection />);

    const title = screen.getByRole('heading', { level: 1, name: 'General' });
    expect(title.className.split(/\s+/)).toEqual(
      expect.arrayContaining(['text-h1', 'font-medium', 'md:hidden']),
    );
  });

  it('uses mobile-safe stacked rows for profile controls', () => {
    render(<GeneralSection />);

    const fullName = screen.getByRole('textbox', { name: 'Full name' });
    expect(fullName).toHaveClass('w-full');
    expect(fullName.parentElement).toHaveClass('w-full', 'min-w-0');
    expect(fullName.parentElement?.parentElement).toHaveClass('flex-col', 'sm:flex-row');
  });

  it('leaves response style, instructions and memory to Personalization and links there', () => {
    render(<GeneralSection />);

    expect(screen.queryByRole('combobox', { name: 'Response style' })).toBeNull();
    expect(screen.queryByRole('textbox', { name: /Instructions for AGI/ })).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'More about you' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Warmth' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Personalization' })).toHaveAttribute(
      'href',
      '/settings/personalization',
    );
  });
});

describe('GeneralSection switches', () => {
  it('draws the follow-up suggestions switch as the shared switch, whose off state keeps a visible edge', () => {
    render(<GeneralSection />);

    const control = screen.getByRole('switch', { name: 'Suggest follow-ups after web searches' });
    expect(control).toHaveAttribute('data-state');
    expect(control.className).toContain(
      'data-[state=unchecked]:border-[color:var(--switch-off-edge)]',
    );
  });

  it('offers "Show model name under responses", off, beside the image and video model rows', () => {
    render(<GeneralSection />);

    const control = screen.getByRole('switch', { name: 'Show model name under responses' });
    expect(control).toHaveAttribute('aria-checked', 'false');
    const row = control.closest('div');
    expect(row?.textContent).toContain('Show model name under responses');
  });

  it('leaves the appearance controls to the Appearance page', () => {
    render(<GeneralSection />);

    expect(screen.queryByRole('group', { name: 'Theme' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Accent color' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Motion' })).toBeNull();
    expect(screen.queryByRole('switch', { name: 'Wrap long code lines' })).toBeNull();
    for (const name of ['Contrast', 'Chat font', 'Chat text size', 'Code theme']) {
      expect(screen.queryByRole('combobox', { name })).toBeNull();
    }
  });
});

describe('GeneralSection read-aloud disclosure', () => {
  beforeEach(() => {
    serverVoice.served = true;
    mocks.fetchPreferences.mockReset();
    mocks.fetchPreferences.mockResolvedValue({});
    mocks.tts.isSupported = true;
    mocks.tts.voices = [{ voiceURI: 'voice-a', name: 'Voice A', lang: 'en-US' }];
  });

  it('says where the audio goes instead of offering an output picker it cannot honour', () => {
    render(<GeneralSection />);

    expect(screen.getByRole('combobox', { name: 'Backup read-aloud voice' })).toBeVisible();
    expect(screen.getByText(/system default output device/i)).toBeVisible();
    expect(screen.getByText(/uses a few credits per reply/i)).toBeVisible();
  });

  it('calls the device voice the read-aloud voice while no cloud voice is served', () => {
    serverVoice.served = false;
    render(<GeneralSection />);

    expect(screen.getByRole('combobox', { name: 'Read-aloud voice' })).toBeVisible();
    expect(screen.queryByText(/credits per reply/i)).toBeNull();
  });

  it('describes read-aloud without denying the separate voice mode', () => {
    render(<GeneralSection />);

    expect(screen.getByText(/The AGI voice uses a few credits per reply/i)).toBeVisible();
    expect(screen.queryByText(/no hands-free voice conversation/i)).toBeNull();
  });

  it('states how far display-language translation actually reaches', () => {
    render(<GeneralSection />);

    expect(
      screen.getByText(
        /Translates menus, navigation, pricing and most setting names\. Explanations stay in English\./i,
      ),
    ).toBeVisible();
  });

  it('explains the absence rather than hiding the row when no voices exist', () => {
    mocks.tts.isSupported = false;
    mocks.tts.voices = [];

    render(<GeneralSection />);

    expect(screen.getByText(/This browser has no voices/i)).toBeVisible();
  });
});

describe('GeneralSection row density', () => {
  beforeEach(() => {
    mocks.fetchPreferences.mockReset();
    mocks.fetchPreferences.mockResolvedValue({});
  });

  it('shows no loading text once preferences have resolved', async () => {
    render(<GeneralSection />);

    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(screen.queryByText(/loading/i)).toBeNull();
  });

  it('renders no prose card around the profile form', async () => {
    render(<GeneralSection />);

    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(document.querySelector('[class*="rounded-xl border"]')).toBeNull();
  });
});

describe('GeneralSection profile save', () => {
  beforeEach(() => {
    mocks.fetchPreferences.mockResolvedValue({});
    vi.mocked(savePreferenceNamespace).mockReset();
    vi.mocked(savePreferenceNamespace).mockResolvedValue({ version: null });
    vi.mocked(saveDisplayName).mockReset();
  });

  it('saves an edited full name to the account, trimmed', async () => {
    render(<GeneralSection />);
    const fullName = screen.getByRole('textbox', { name: 'Full name' });
    await waitFor(() => expect(fullName).toBeEnabled());

    await userEvent.clear(fullName);
    await userEvent.type(fullName, '  Ada Lovelace  ');
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }));

    await screen.findByText('Saved');
    expect(vi.mocked(saveDisplayName)).toHaveBeenLastCalledWith('Ada Lovelace');
    expect(savePreferenceNamespace).not.toHaveBeenCalled();
  });

  it('keeps Save profile unavailable while the full name is empty', async () => {
    render(<GeneralSection />);
    const fullName = screen.getByRole('textbox', { name: 'Full name' });
    await waitFor(() => expect(fullName).toBeEnabled());

    await userEvent.clear(fullName);

    expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled();
    expect(vi.mocked(saveDisplayName)).not.toHaveBeenCalled();
  });
});

describe('GeneralSection composer captions', () => {
  beforeEach(() => {
    mocks.fetchPreferences.mockReset();
    mocks.fetchPreferences.mockResolvedValue({});
    mocks.settings.followUpBehavior = 'queue';
    mocks.setFollowUpBehavior.mockReset();
  });

  it('groups the send and follow-up controls under a Composer heading', () => {
    render(<GeneralSection />);

    const composer = screen.getByRole('region', { name: 'Composer' });
    expect(within(composer).getByRole('switch', { name: 'Send with Enter' })).toBeVisible();
    expect(within(composer).getByRole('group', { name: 'Follow-up behavior' })).toBeVisible();
  });

  it('offers follow-up behavior as a Queue or Steer choice that marks the saved one', async () => {
    render(<GeneralSection />);

    const group = screen.getByRole('group', { name: 'Follow-up behavior' });
    expect(screen.queryByRole('combobox', { name: 'Follow-up behavior' })).toBeNull();
    expect(within(group).getByRole('button', { name: 'Queue' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(group).getByRole('button', { name: 'Steer' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    await userEvent.click(within(group).getByRole('button', { name: 'Steer' }));

    expect(mocks.setFollowUpBehavior).toHaveBeenCalledWith('steer');
  });

  it('names the shortcut that sends one follow-up the other way', () => {
    render(<GeneralSection />);

    const keys = formatShortcutKeys(COMPOSER_FOLLOW_UP_INVERT_SHORTCUT, safePlatform.isMac()).join(
      ' + ',
    );
    expect(
      screen.getByText(
        `What happens when you send while AGI replies. ${keys} does the opposite once.`,
      ),
    ).toBeVisible();
  });

  it('links Open source licenses to the generated notices page in a new tab', () => {
    render(<GeneralSection />);

    const view = screen.getByRole('link', { name: 'View open source licenses' });
    expect(view).toHaveTextContent('View');
    expect(view).toHaveAttribute('href', '/legal/open-source');
    expect(view).toHaveAttribute('target', '_blank');
    expect(screen.getByText('Third-party notices for bundled dependencies.')).toBeVisible();
  });

  it('draws Save profile as the ink primary action, not the accent', async () => {
    render(<GeneralSection />);
    const save = screen.getByRole('button', { name: 'Save profile' });
    expect(save.className).toContain('bg-primary');
    expect(save.className).toContain('text-primary-foreground');
    expect(save.className).not.toMatch(/action-primary|chat-accent-primary/);
  });
});

describe('GeneralSection reasoning effort', () => {
  beforeEach(() => {
    mocks.fetchPreferences.mockReset();
    mocks.fetchPreferences.mockResolvedValue({});
    mocks.selectedModelId = 'auto';
    mocks.thinking = { enabled: false, effort: 'medium' };
    mocks.subscription = null;
  });

  function effortOptions(): string[] {
    const select = screen.getByRole('combobox', { name: 'Reasoning effort' });
    return within(select)
      .getAllByRole('option')
      .map((option) => option.textContent ?? '');
  }

  it('names the off stop "none", as the composer and the API do, never "Off"', () => {
    render(<GeneralSection />);

    expect(effortOptions()).toEqual(['none', 'low', 'medium', 'high', 'xhigh', 'max']);
  });

  it('lists the stops of the picked model ladder, with none first, and no others', () => {
    const defaults = ['none', 'low', 'medium', 'high', 'xhigh', 'max'];
    const model = getModels().find((candidate) => {
      const levels = getEffortLadder(candidate.id, null).levels;
      return (
        levels.length > 0 &&
        levels.join() !== defaults.join() &&
        !isAlwaysOnReasoningModel(getModelReasoning(candidate.id))
      );
    });
    if (!model) throw new Error('the catalog has no model whose ladder differs from the default');
    mocks.selectedModelId = model.id;
    render(<GeneralSection />);

    const levels = getEffortLadder(model.id, null).levels;
    expect(effortOptions()).toEqual(levels.includes('none') ? [...levels] : ['none', ...levels]);
  });

  it.each([
    ['nothing was picked', { enabled: null, effort: null }],
    ['reasoning was turned off for another model', { enabled: false, effort: null }],
  ])('names the effort sent to a model that always reasons when %s', (_when, thinking) => {
    const model = getModels().find(
      ({ id }) =>
        isAlwaysOnReasoningModel(getModelReasoning(id)) &&
        getEffortLadder(id, null).levels.length > 0,
    );
    if (!model) throw new Error('the catalog has no model that always reasons with an effort');
    mocks.selectedModelId = model.id;
    mocks.thinking = thinking;
    render(<GeneralSection />);

    const sent = resolveThinkingSendPolicy({ modelId: model.id, requestedThinking: false }).effort;
    expect(sent).toBeDefined();
    expect(screen.getByRole('combobox', { name: 'Reasoning effort' })).toHaveValue(sent);
    expect(effortOptions()).not.toContain('none');
  });

  it('names the most the plan allows for a level picked above it', () => {
    const [model] = getModels().flatMap(({ id }) => {
      const picked = getEffortLadder(id, 'free').gated[0];
      const allowed = clampEffortToEntitlement(id, picked, 'free');
      return picked && allowed !== getEffortLadder(id, 'free').defaultEffort
        ? [{ id, picked, allowed }]
        : [];
    });
    if (!model) throw new Error('the catalog has no model that starts below what Free allows');
    mocks.selectedModelId = model.id;
    mocks.thinking = { enabled: true, effort: model.picked };
    mocks.subscription = { tier: 'free' };
    render(<GeneralSection />);

    expect(screen.getByRole('combobox', { name: 'Reasoning effort' })).toHaveValue(model.allowed);
  });

  describe('on Auto', () => {
    const PICKS: Effort[] = ['none', 'low', 'medium', 'high', 'xhigh', 'max'];
    const effortRow = () => screen.getByRole('combobox', { name: 'Reasoning effort' });
    const levelsOf = (tier: string) =>
      listAutoModelKeys({
        selection: 'auto',
        subscriptionTier: tier,
        runtimeProfileId: 'web/cloud-chat',
        excludedProviders: AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS,
      }).filter((id) => getEffortLadder(id, tier).levels.length > 0);
    const sentTo = (tier: string, picked: Effort) =>
      new Set(levelsOf(tier).map((id) => clampEffortToEntitlement(id, picked, tier)));

    it('locks the levels that no model of the Free plan gets, and offers no other', () => {
      mocks.subscription = { tier: 'free' };
      render(<GeneralSection />);

      const options = within(effortRow()).getAllByRole<HTMLOptionElement>('option');
      for (const level of PICKS) {
        const option = options.find(({ value }) => value === level);
        if (sentTo('free', level).has(level)) expect(option).toBeEnabled();
        else expect(option).toBeDisabled();
      }
      expect(options.filter(({ disabled }) => disabled).length).toBeGreaterThan(0);
      expect(screen.getByRole('option', { name: 'max, not on your plan' })).toBeDisabled();
    });

    it.each(
      ['free', 'premium', 'max', 'team'].flatMap((tier) =>
        PICKS.map((pick) => [tier, pick] as const),
      ),
    )(
      'on %s names only what is sent when %s was picked, and every other level a model runs at',
      (tier, picked) => {
        mocks.subscription = { tier };
        mocks.thinking = { enabled: picked !== 'none', effort: picked };
        render(<GeneralSection />);

        const sent = sentTo(tier, picked);
        const shown = (effortRow() as HTMLSelectElement).value as Effort;
        expect(sent).toContain(shown);
        if (sent.has(picked)) expect(shown).toBe(picked);
        const note = screen.queryByText(/^On Auto, /)?.textContent ?? '';
        for (const other of PICKS.filter((level) => level !== shown)) {
          const named = new RegExp(`\\b${EFFORT_LABEL[other]}\\b`).test(
            note.replace(/ no effort/, ''),
          );
          expect(named).toBe(sent.has(other));
        }
      },
    );

    it('names the level the models start at when nothing was picked, or that each has its own', () => {
      for (const tier of ['free', 'premium']) {
        mocks.subscription = { tier };
        mocks.thinking = { enabled: null, effort: null };
        const { unmount } = render(<GeneralSection />);
        const starts = new Set(levelsOf(tier).map((id) => getModelReasoning(id).defaultEffort));
        const shown = (effortRow() as HTMLSelectElement).selectedOptions[0]?.textContent;
        expect(shown).toBe(
          starts.size === 1 ? EFFORT_LABEL[[...starts][0]!] : "each model's own level",
        );
        unmount();
      }
    });

    it.each(['premium', 'max', 'team'])(
      'on %s says that some models have no levels only when Auto can choose one that has none',
      (tier) => {
        const query = {
          selection: 'auto',
          subscriptionTier: tier,
          runtimeProfileId: 'web/cloud-chat',
        } as const;
        const hasNoLevels = (id: string) => getEffortLadder(id, tier).levels.length === 0;
        const chosen = listAutoModelKeys({
          ...query,
          excludedProviders: AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS,
        });
        // A model Auto never chooses is the one without levels, or this proves nothing.
        expect(listAutoModelKeys(query).some(hasNoLevels)).toBe(true);
        expect(chosen.some(hasNoLevels)).toBe(false);

        mocks.subscription = { tier };
        mocks.thinking = { enabled: true, effort: 'low' };
        render(<GeneralSection />);
        expect(screen.queryByText(/some models have no effort levels/)).toBeNull();
      },
    );

    it('keeps a picked none as the level that is sent', async () => {
      mocks.subscription = { tier: 'free' };
      mocks.thinking = { enabled: true, effort: 'low' };
      render(<GeneralSection />);

      await userEvent.selectOptions(effortRow(), 'none');
      expect(mocks.setEffort).toHaveBeenCalledWith('none');
    });
  });
});

describe('the Default model row', () => {
  it('writes the same default a new chat starts from, so a later picker choice is the only thing that outranks it', async () => {
    const modelId = getDefaultModelFor('free', 'chat');
    mocks.availableModels = [
      {
        id: modelId,
        name: 'Fixture default',
        provider: 'OpenAI',
        providerKey: 'openai',
        description: '',
      },
    ];
    mocks.fetchPreferences.mockResolvedValue({});
    resetLastPickedModelForTest();
    render(<GeneralSection />);

    await userEvent.selectOptions(
      await screen.findByRole('combobox', { name: 'Default model' }),
      modelId,
    );

    await waitFor(() => expect(mocks.saveDefault).toHaveBeenCalledWith(modelId));
    await waitFor(() => expect(getLastPick()?.modelId).toBe(modelId));
    mocks.availableModels = [];
    resetLastPickedModelForTest();
  });
});

describe('GeneralSection while a choice could not be saved', () => {
  it('leaves the notice to the window that holds the section', () => {
    const { setStatus } = useCloudSettingsSyncStatusStore.getState();
    setStatus('Your settings did not reach your account.', null);
    try {
      render(<GeneralSection />);
      expect(screen.queryByText(/did not reach your account/)).toBeNull();
    } finally {
      setStatus(null, null);
    }
  });
});
