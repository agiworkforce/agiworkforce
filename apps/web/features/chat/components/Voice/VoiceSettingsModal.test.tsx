import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PICKER_ROUTING_CHOICE_OPTIONS, ROUTING_PROFILE_CHOICE_OPTIONS } from '@agiworkforce/types';
import { VoiceSettingsModal, type VoiceChatIntelligence } from './VoiceSettingsModal';
import { VOICE_LANGUAGE_AUTO } from '@features/chat/stores/voice-session-store';

function fakeGradient(): CanvasGradient {
  return { addColorStop: vi.fn() } as unknown as CanvasGradient;
}

function stubCanvasContext() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    fillRect: vi.fn(),
    clip: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    createRadialGradient: vi.fn(fakeGradient),
    fillStyle: '',
  } as unknown as CanvasRenderingContext2D);
}

function renderModal(chatIntelligence?: VoiceChatIntelligence) {
  render(
    <VoiceSettingsModal
      open
      reducedMotion
      voices={[{ voiceURI: 'voice-a', name: 'Aria', lang: 'en-US' }]}
      voiceUri="voice-a"
      chatIntelligence={chatIntelligence}
      language={VOICE_LANGUAGE_AUTO}
      onOpenChange={vi.fn()}
      onVoiceChange={vi.fn()}
      onLanguageChange={vi.fn()}
    />,
  );
}

// The orb at the top of this modal is a picture of the voice, not a way to
// start one. Mounting the interactive orb here gave it a tab stop that
// announced a toggle and did nothing when activated, and a polite live region
// that read out an orb state nobody had changed.
describe('the voice settings orb is decoration, not a control', () => {
  beforeEach(() => {
    stubCanvasContext();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('offers no orb button to focus or activate', () => {
    renderModal();

    expect(screen.queryByTestId('voice-orb')).not.toBeInTheDocument();
    for (const control of screen.getAllByRole('button')) {
      expect(control).not.toHaveAttribute('aria-pressed');
    }
  });

  it('announces no orb state, because none of it is changing', () => {
    renderModal();

    expect(screen.queryByTestId('voice-orb-state')).not.toBeInTheDocument();
  });

  it('still paints the orb', () => {
    renderModal();

    expect(document.querySelector('canvas')).not.toBeNull();
  });
});

describe('the voice page dots', () => {
  beforeEach(() => {
    stubCanvasContext();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('are buttons that select their voice and mark the active one', async () => {
    const onVoiceChange = vi.fn();
    render(
      <VoiceSettingsModal
        open
        reducedMotion
        voices={[
          { voiceURI: 'voice-a', name: 'Aria', lang: 'en-US' },
          { voiceURI: 'voice-b', name: 'Bram', lang: 'en-GB' },
        ]}
        voiceUri="voice-a"
        language={VOICE_LANGUAGE_AUTO}
        onOpenChange={vi.fn()}
        onVoiceChange={onVoiceChange}
        onLanguageChange={vi.fn()}
      />,
    );

    const dots = screen.getByTestId('voice-carousel-dots');
    expect(dots).not.toHaveAttribute('aria-hidden');
    expect(within(dots).getByRole('button', { name: 'Aria' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(within(dots).getByRole('button', { name: 'Bram' })).not.toHaveAttribute('aria-current');

    await userEvent.click(within(dots).getByRole('button', { name: 'Bram' }));
    expect(onVoiceChange).toHaveBeenCalledWith('voice-b');
  });
});

describe('the intelligence control is scoped to the chat', () => {
  beforeEach(() => {
    stubCanvasContext();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('names the setting as chat intelligence and does not promise it shapes a voice turn', () => {
    renderModal({ choice: 'auto', onChange: vi.fn() });

    expect(screen.getByText('Chat intelligence')).toBeInTheDocument();
    expect(screen.queryByText(/how much intelligence a voice turn gets/)).not.toBeInTheDocument();
    expect(screen.getByText(/the intelligence for typed replies/)).toBeInTheDocument();
  });

  it('offers the two choices the composer picker offers and applies the one chosen', async () => {
    const onChange = vi.fn();
    renderModal({ choice: 'auto', onChange });

    const fast = PICKER_ROUTING_CHOICE_OPTIONS.find((option) => option.choice === 'speed')!;
    const trigger = screen.getByTestId('voice-settings-intelligence');
    await userEvent.click(trigger);
    const menu = screen.getByRole('menu', { name: 'Chat intelligence' });
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(PICKER_ROUTING_CHOICE_OPTIONS.map((option) => expect.stringContaining(option.label)));
    expect(within(menu).queryByRole('menuitem', { name: /Best|Economy/ })).toBeNull();
    await userEvent.click(within(menu).getByRole('menuitem', { name: new RegExp(fast.label) }));

    expect(onChange).toHaveBeenCalledWith('speed');
  });

  it('shows a Best choice stored before as it is, so the label matches the turns', async () => {
    const best = ROUTING_PROFILE_CHOICE_OPTIONS.find((option) => option.choice === 'quality')!;
    renderModal({ choice: 'quality', onChange: vi.fn() });

    expect(screen.getByTestId('voice-settings-intelligence').textContent).toContain(best.label);
  });

  it('leaves the control out where the chat cannot route by intelligence', () => {
    renderModal();

    expect(screen.queryByText('Chat intelligence')).not.toBeInTheDocument();
    expect(screen.queryByTestId('voice-settings-intelligence')).not.toBeInTheDocument();
    expect(screen.queryByText(/the intelligence for typed replies/)).not.toBeInTheDocument();
  });
});
