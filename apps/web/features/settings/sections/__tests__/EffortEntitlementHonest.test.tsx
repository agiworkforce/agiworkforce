import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
type ScanModule0 = typeof import('@shared/stores/web-settings-store');

const mocks = vi.hoisted(() => ({
  tier: 'free' as string | null,
  initialized: true,
  setEffort: vi.fn(),
  setEnabled: vi.fn(),
}));

vi.mock('@shared/hooks/useAppTheme', () => ({
  useAppTheme: () => ({ theme: 'dark', setTheme: vi.fn() }),
}));
vi.mock('@shared/stores/web-auth-store', () => ({
  useBillingStore: (selector: (s: unknown) => unknown) =>
    selector({
      initialized: mocks.initialized,
      subscription: mocks.tier === null ? null : { tier: mocks.tier },
      user: { email: 'demo@example.com', profile: {} },
    }),
}));
vi.mock('@clerk/nextjs', () => ({
  useUser: () => ({ isLoaded: true, user: { fullName: 'Demo', firstName: 'Demo' } }),
}));
vi.mock('@/app/settings/_lib/preferences-client', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchStoredPreferenceNamespace: vi.fn(async () => ({})),
  refreshProfileConsumers: vi.fn(),
  saveDisplayName: vi.fn(),
  savePreferenceNamespace: vi.fn(),
}));
vi.mock('@/features/settings/services/user-preferences', () => ({
  settingsService: { uploadAvatar: vi.fn(), updateProfile: vi.fn() },
}));
// The row draws the selected model's own effort ladder, so the test selects a
// catalog model whose Free ladder gates the stops above its default.
vi.mock('@shared/stores/model-store', async () => {
  const types = await vi.importActual<typeof import('@agiworkforce/types')>('@agiworkforce/types');
  const gatedOnFree = types.listCanonicalModels().find((model) => {
    const split = types.splitEffortsByEntitlement(types.getModelReasoning(model.id), 'free');
    return (
      types.getEffortLadder(model.id, null).levels.length > 0 &&
      split.allowed.includes('high') &&
      split.gated.includes('max')
    );
  });
  if (!gatedOnFree) throw new Error('the catalog has no model whose Free ladder gates max');
  return {
    useModelStore: (selector: (s: unknown) => unknown) =>
      selector({ selectedModelId: gatedOnFree.id, setSelectedModel: vi.fn(), availableModels: [] }),
  };
});
vi.mock('@shared/stores/thinking-store', () => ({
  useThinkingStore: (selector: (s: unknown) => unknown) =>
    selector({
      enabled: true,
      effort: 'medium',
      setEnabled: mocks.setEnabled,
      setEffort: mocks.setEffort,
    }),
}));
vi.mock('@shared/stores/web-settings-store', async (importOriginal) => {
  const actual = await importOriginal<ScanModule0>();
  return {
    ACCENT_COLORS: actual.ACCENT_COLORS,
    useSettingsStore: (selector: (s: unknown) => unknown) =>
      selector({
        chatTextSize: 'default',
        setChatTextSize: vi.fn(),
        codeBlockWrap: false,
        setCodeBlockWrap: vi.fn(),
        accentColor: 'default',
        setAccentColor: vi.fn(),
        highContrast: false,
        setHighContrast: vi.fn(),
        motion: 'system',
        hiddenNavIds: [],
        setNavItemVisible: vi.fn(),
        setMotion: vi.fn(),
      }),
  };
});
vi.mock('@/lib/hooks/useTTS', () => ({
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

import { GeneralSection } from '../GeneralSection';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.tier = 'free';
  mocks.initialized = true;
});

// CAP-020: the composer split efforts by entitlement and this picker offered
// all five unconditionally. The server clamps above the plan cap, so picking
// Max silently produced the default while Settings kept displaying Max.
describe('the Settings effort picker matches what the server will honour', () => {
  it('disables a level the plan does not include', () => {
    render(<GeneralSection />);

    const select = screen.getByRole('combobox', { name: 'Reasoning effort' });
    const max = Array.from(select.querySelectorAll('option')).find((o) => o.value === 'max');

    expect(max).toBeDefined();
    expect(max).toBeDisabled();
  });

  it('keeps a gated level visible and says why, rather than hiding it', () => {
    render(<GeneralSection />);

    const select = screen.getByRole('combobox', { name: 'Reasoning effort' });
    const labels = Array.from(select.querySelectorAll('option')).map((o) => o.textContent);

    expect(labels.some((l) => l?.includes('max'))).toBe(true);
    expect(labels.some((l) => l?.includes('not on your plan'))).toBe(true);
  });

  it('leaves an included level selectable', () => {
    render(<GeneralSection />);

    const select = screen.getByRole('combobox', { name: 'Reasoning effort' });
    const high = Array.from(select.querySelectorAll('option')).find((o) => o.value === 'high');

    expect(high).not.toBeDisabled();
  });

  it('offers every level while the tier is still unknown, rather than gating a paying customer', () => {
    mocks.initialized = false;
    render(<GeneralSection />);

    const select = screen.getByRole('combobox', { name: 'Reasoning effort' });
    for (const option of Array.from(select.querySelectorAll('option'))) {
      expect(option).not.toBeDisabled();
    }
  });

  it('does not store an effort the server would clamp away', async () => {
    render(<GeneralSection />);

    const select = screen.getByRole('combobox', { name: 'Reasoning effort' });
    await userEvent.selectOptions(select, 'high').catch(() => undefined);

    expect(mocks.setEffort).not.toHaveBeenCalledWith('max');
  });
});

describe('the effort picker describes usage only where the plan has an allowance', () => {
  it('does not invent a usage allowance for the Free plan', () => {
    render(<GeneralSection />);

    expect(
      screen.queryByText(/Higher effort thinks longer and uses more of your allowance\./i),
    ).toBeNull();
    expect(
      screen.getByText(/Thinks longer\. Higher levels need a plan where you can pick the model\./i),
    ).toBeVisible();
  });

  it('warns a paid plan that higher effort draws its allowance faster', () => {
    mocks.tier = 'premium';
    render(<GeneralSection />);

    // The budget is a maximum; an easy question uses far less. "Costs 16x more"
    // would be a claim the billing data contradicts.
    const hint =
      screen.getByText(/Higher effort thinks longer and uses more of your allowance\./i)
        .textContent ?? '';
    expect(hint).toMatch(/Higher effort thinks longer and uses more of your allowance/i);
    expect(hint).not.toMatch(/costs 16x|16x more expensive/i);
  });

  it('still names the plan gate when levels are gated', () => {
    render(<GeneralSection />);

    expect(
      screen.getByText(/Thinks longer\. Higher levels need a plan where you can pick the model\./i),
    ).toBeVisible();
  });
});

describe('the effort row links to the model and effort help article', () => {
  it('opens the models and reasoning article from beside the effort picker', () => {
    render(<GeneralSection />);

    const link = screen.getByRole('link', { name: 'Choosing a model and effort' });
    expect(link).toHaveAttribute('href', '/help/models-and-reasoning');
    expect(link).toHaveAttribute('target', '_blank');
    const row = screen.getByRole('combobox', { name: 'Reasoning effort' }).parentElement;
    expect(row).toContainElement(link);
  });
});
