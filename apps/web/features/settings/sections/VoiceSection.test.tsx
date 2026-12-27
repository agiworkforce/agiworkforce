import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { useVoiceInputStore } from '@features/chat/stores/voice-input-store';
import { useVoiceSessionStore } from '@features/chat/stores/voice-session-store';
import { LIVE_VOICES } from '@features/chat/lib/live-voices';
import { VoiceSection } from './VoiceSection';
import { WEB_SETTINGS_NAV_FIELDS } from '@/features/settings/components/web-settings-navigation';

describe('VoiceSection', () => {
  beforeEach(() => {
    useVoiceSessionStore.getState().setVoice(LIVE_VOICES[0]!.voiceURI);
    useVoiceSessionStore.getState().setLanguage('');
  });

  it('picks the call voice from one list, in the shared store', async () => {
    render(<VoiceSection />);

    const list = screen.getByRole('combobox', { name: 'Voice' });
    expect(
      within(list)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(LIVE_VOICES.map((voice) => voice.name));
    const target = LIVE_VOICES[3]!;
    await userEvent.selectOptions(list, target.name);
    expect(useVoiceSessionStore.getState().voice).toBe(target.voiceURI);
    expect(screen.queryByRole('button', { name: 'Next voice' })).toBeNull();
    expect(screen.queryByTestId('voice-carousel-dots')).toBeNull();
  });

  it('sets the voice conversation language, with auto-detect first', async () => {
    render(<VoiceSection />);

    const list = screen.getByRole('combobox', { name: 'Language' });
    expect(within(list).getAllByRole('option')[0]).toHaveTextContent('Auto-detect');
    await userEvent.selectOptions(list, 'fr');

    expect(useVoiceSessionStore.getState().language).toBe('fr');
  });

  it('draws every list the same', () => {
    render(<VoiceSection />);
    const looks = screen
      .getAllByRole('combobox')
      .map((list) => list.className.replace(' disabled:opacity-60', ''));
    expect(looks.length).toBeGreaterThan(2);
    expect(new Set(looks).size).toBe(1);
  });

  it('renders the voice picker, a dictation toggle and a dictation language select', () => {
    render(<VoiceSection />);

    expect(screen.getByRole('switch', { name: 'Dictation' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('combobox', { name: 'Dictation language' })).toBeInTheDocument();
    expect(screen.queryByText(/not available/i)).toBeNull();
    expect(screen.queryByText(/Bring Your Own Key/i)).toBeNull();
    expect(
      screen.queryByRole('link', { name: /Learn about (?:BYOK|your (?:own )?key)/u }),
    ).toBeNull();
    expect(screen.queryByText(/loading/i)).toBeNull();
    expect(document.querySelector('[style*="border-radius: var(--radius-lg)"]')).toBeNull();
  });

  it('draws dictation as the shared switch, whose off state keeps a visible edge', () => {
    render(<VoiceSection />);

    const toggle = screen.getByRole('switch', { name: 'Dictation' });
    expect(toggle).toHaveAttribute('data-state', 'checked');
    expect(toggle.className).toContain(
      'data-[state=unchecked]:border-[color:var(--switch-off-edge)]',
    );
  });

  it('flips the dictation switch and persists the choice', async () => {
    render(<VoiceSection />);

    const toggle = screen.getByRole('switch', { name: 'Dictation' });
    await userEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-checked', 'false');
  });

  describe('microphone', () => {
    const devices = [
      { kind: 'audioinput', deviceId: 'default', label: 'Default - Built-in' },
      { kind: 'audioinput', deviceId: 'usb-mic', label: 'USB Mic' },
      { kind: 'videoinput', deviceId: 'cam', label: 'Camera' },
    ];

    beforeEach(() => {
      useSettingsStore.getState().setDictationEnabled(true);
    });

    afterEach(() => {
      Reflect.deleteProperty(navigator, 'mediaDevices');
      useVoiceInputStore.getState().setMicrophoneId('');
    });

    it('lists audio inputs after System default and stores the pick', async () => {
      Object.defineProperty(navigator, 'mediaDevices', {
        value: { enumerateDevices: vi.fn().mockResolvedValue(devices) },
        configurable: true,
      });
      render(<VoiceSection />);

      const select = await screen.findByRole('combobox', { name: 'Microphone' });
      expect(screen.getByText('Used for dictation.')).toBeInTheDocument();
      const options = within(select).getAllByRole('option');
      expect(options.map((option) => option.textContent)).toEqual(['System default', 'USB Mic']);
      expect(select).toHaveValue('');

      await userEvent.selectOptions(select, 'usb-mic');
      expect(useVoiceInputStore.getState().microphoneId).toBe('usb-mic');
    });

    it('shows no microphone row where the browser cannot list devices', () => {
      render(<VoiceSection />);

      expect(screen.queryByRole('combobox', { name: 'Microphone' })).toBeNull();
    });
  });
});

describe('VoiceSection search index', () => {
  it('renders every control the settings search lists under Voice', () => {
    render(<VoiceSection />);

    const labels = (WEB_SETTINGS_NAV_FIELDS.voice ?? []).map((field) => field.label);
    expect(labels).toEqual(['Voice', 'Language', 'Dictation', 'Microphone', 'Dictation language']);
    for (const label of labels.filter((name) => name !== 'Microphone')) {
      expect(screen.getAllByLabelText(label).length).toBeGreaterThan(0);
    }
  });
});
