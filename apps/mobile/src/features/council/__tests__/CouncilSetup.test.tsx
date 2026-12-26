const mockOverview = jest.fn();
const mockEstimate = jest.fn();

jest.mock('../service', () => ({
  ...jest.requireActual('../service'),
  councilApi: {
    overview: (signal?: AbortSignal) => mockOverview(signal),
    estimate: (request: unknown, signal?: AbortSignal) => mockEstimate(request, signal),
  },
}));

import { act, fireEvent, render, screen } from '@testing-library/react-native';
import '@/src/i18n';
import { ApiHttpError } from '@/services/apiErrors';
import { useAuthStore } from '@/src/features/auth/store';
import { useTierStore } from '@/src/features/billing/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useOutputFormatStore } from '@/src/features/chat/store/outputFormatStore';
import { useChatViewStore } from '@/stores/chat/chatViewStore';
import { useSettingsStore } from '@/stores/settingsStore';
import { CouncilChip } from '../components/CouncilChip';
import { CouncilMenuRow } from '../components/CouncilMenuRow';
import { CouncilSetupSheet } from '../components/CouncilSetupSheet';
import {
  clearCouncilComposers,
  noteCouncilDraftLength,
  useCouncilComposerStore,
} from '../composerStore';
import { useCouncilOffer } from '../useCouncilOffer';
import { estimateReply, overviewReply, PRESET_ID } from '@/test-utils/councilFixtures';

const KEY = 'new-chat';
const armed = () => useCouncilComposerStore.getState().armed[KEY];

function Offer() {
  const { offered, blockedReason } = useCouncilOffer(KEY);
  return offered ? (
    <CouncilMenuRow draftKey={KEY} blockedReason={blockedReason} onPress={() => undefined} />
  ) : null;
}

async function openSetup() {
  render(<CouncilSetupSheet draftKey={KEY} />);
  await act(async () => useCouncilComposerStore.getState().openSetup(KEY));
}

beforeEach(() => {
  jest.clearAllMocks();
  clearCouncilComposers();
  mockOverview.mockResolvedValue(overviewReply());
  mockEstimate.mockResolvedValue(estimateReply());
  useChatAppModeStore.setState({ appMode: 'cloud' });
  useAuthStore.setState({ isClerkSignedIn: true });
  useTierStore.setState({ grantedCapabilities: ['canUseCouncil'] });
  useSettingsStore.setState({ isTemporaryChat: false });
});

describe('Council in the plus sheet', () => {
  it('says what it costs and is not on by itself', () => {
    render(<Offer />);
    const row = screen.getByRole('button', { name: 'Council, Very high cost' });
    expect(row.props.accessibilityState).toMatchObject({ disabled: false, selected: false });
    expect(armed()).toBeUndefined();
  });

  it('is left out for a plan without it and for a chat on this phone', () => {
    useTierStore.setState({ grantedCapabilities: ['canUseDeepResearch'] });
    const { rerender } = render(<Offer />);
    expect(screen.queryByTestId('add-to-chat-council')).toBeNull();

    act(() => {
      useTierStore.setState({ grantedCapabilities: ['canUseCouncil'] });
      useChatAppModeStore.setState({ appMode: 'local' });
    });
    rerender(<Offer />);
    expect(screen.queryByTestId('add-to-chat-council')).toBeNull();
  });

  it('cannot be chosen in a temporary chat and says why', () => {
    useSettingsStore.setState({ isTemporaryChat: true });
    render(<Offer />);
    expect(screen.getByText('Council needs a saved chat. Turn off temporary chat.')).toBeTruthy();
    expect(screen.getByTestId('add-to-chat-council').props.accessibilityState.disabled).toBe(true);
  });
});

describe('Council setup', () => {
  it('shows who takes part and what the Default Council uses, then arms the next message', async () => {
    noteCouncilDraftLength(KEY, 42);
    useChatViewStore.getState().setFeature('research', true);
    useOutputFormatStore.getState().setFormat('docx');
    await openSetup();

    expect(mockEstimate).toHaveBeenCalledWith({ objectiveChars: 42 }, expect.anything());
    expect(
      screen.getByRole('radio', { name: 'Default Council' }).props.accessibilityState.checked,
    ).toBe(true);
    expect(screen.getAllByText('Model A, Maker A').length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Usually: 4% of your week')).toBeTruthy();
    expect(screen.getByLabelText('At most, then it stops: 12% of your week')).toBeTruthy();
    expect(screen.getByText('Change roles, models and limits on the web.')).toBeTruthy();
    expect(armed()).toBeUndefined();

    fireEvent.press(screen.getByTestId('council-setup-use'));
    expect(armed()).toEqual({ choice: 'default', name: null, config: null });
    expect(screen.queryByTestId('council-setup')).toBeNull();
    expect(useChatViewStore.getState().features.research).toBe(false);
    expect(useOutputFormatStore.getState().format).toBeNull();
  });

  it('offers saved and ready-made councils and estimates the one picked', async () => {
    await openSetup();
    expect(screen.getByRole('radio', { name: 'General research' })).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByRole('radio', { name: 'Release review' }));
    });

    const preset = overviewReply().presets[0]!;
    expect(mockEstimate).toHaveBeenLastCalledWith(
      { config: preset.config, objectiveChars: 0 },
      expect.anything(),
    );
    fireEvent.press(screen.getByTestId('council-setup-use'));
    expect(armed()).toEqual({
      choice: `saved:${PRESET_ID}`,
      name: 'Release review',
      config: preset.config,
    });
  });

  it('states credits where credits pay, and never invents a missing amount', async () => {
    mockEstimate.mockResolvedValue(
      estimateReply({
        funding: 'credits',
        typical: { credits: 340, planPercent: null },
        ceiling: { credits: 1_200, planPercent: null },
        suggestedLimit: { unit: 'credits', value: 800 },
      }),
    );
    await openSetup();
    expect(screen.getByLabelText('Usually: 340 credits')).toBeTruthy();
    expect(screen.getByLabelText('At most, then it stops: 1,200 credits')).toBeTruthy();
    expect(screen.queryByText('800 credits')).toBeNull();

    mockEstimate.mockResolvedValue(
      estimateReply({ typical: { credits: null, planPercent: null } }),
    );
    await act(async () => {
      fireEvent.press(screen.getByRole('radio', { name: 'General research' }));
    });
    expect(
      screen.getByText('The estimate is unavailable because a model here has no price.'),
    ).toBeTruthy();
  });

  it('cannot be used while the estimate is missing, and asks for it again', async () => {
    mockEstimate.mockRejectedValueOnce(new ApiHttpError('Too many requests.', 429, 'slow_down'));
    await openSetup();
    expect(screen.getByText('Too many requests.')).toBeTruthy();
    expect(screen.getByTestId('council-setup-use').props.accessibilityState.disabled).toBe(true);

    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    });
    expect(screen.getByTestId('council-setup-use').props.accessibilityState.disabled).toBe(false);
  });

  it('gives the server’s reason when Council is closed, without naming plans', async () => {
    mockOverview.mockResolvedValue(
      overviewReply({
        available: false,
        unavailable: { reason: 'workspace', message: 'Your workspace has turned Council off.' },
      }),
    );
    await openSetup();
    expect(screen.getByText('Your workspace has turned Council off.')).toBeTruthy();
    expect(screen.queryByTestId('council-setup-use')).toBeNull();
    expect(mockEstimate).not.toHaveBeenCalled();

    screen.unmount();
    mockOverview.mockResolvedValue(
      overviewReply({
        available: false,
        unavailable: { reason: 'plan', message: 'Council is included in Max.' },
      }),
    );
    clearCouncilComposers();
    await openSetup();
    expect(screen.getByText('Council is not available for your account.')).toBeTruthy();
  });

  it('is turned off from the chip and from the sheet', async () => {
    const council = { choice: 'default', name: null, config: null };
    useCouncilComposerStore.getState().arm(KEY, council);
    render(<CouncilChip draftKey={KEY} council={council} />);
    fireEvent.press(screen.getByRole('button', { name: 'Turn off Council' }));
    expect(armed()).toBeUndefined();
    screen.unmount();

    useCouncilComposerStore.getState().arm(KEY, council);
    await openSetup();
    fireEvent.press(screen.getByRole('button', { name: 'Turn off Council' }));
    expect(armed()).toBeUndefined();
    expect(screen.queryByTestId('council-setup')).toBeNull();
  });
});
