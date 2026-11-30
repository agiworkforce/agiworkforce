import { createRef } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { VOICE_MICROPHONE } from '@agiworkforce/unified-chat';

import { VoiceComposer } from './VoiceComposer';

const DEVICE = 'Built-in Microphone';

function renderComposer(overrides: Partial<Parameters<typeof VoiceComposer>[0]> = {}) {
  const props = {
    value: '',
    muted: false,
    deviceName: DEVICE,
    dockOpen: false,
    dockTriggerRef: createRef<HTMLButtonElement>(),
    onChange: vi.fn(),
    onSubmit: vi.fn(),
    onToggleMute: vi.fn(),
    onToggleDock: vi.fn(),
    onExit: vi.fn(),
    ...overrides,
  };
  render(<VoiceComposer {...props} />);
  return props;
}

describe('VoiceComposer', () => {
  it('carries the add menu, the field, the microphone and the way out, and nothing else', () => {
    renderComposer();

    expect(screen.getByLabelText('Add photos and files')).toBeInTheDocument();
    expect(screen.getByTestId('voice-composer-field')).toHaveAttribute('placeholder', 'Type');
    expect(screen.getByTestId('voice-mute-toggle')).toBeInTheDocument();
    expect(screen.getByTestId('voice-exit-button')).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(3);
    expect(screen.queryByTestId('voice-captions-toggle')).toBeNull();
    expect(screen.queryByTestId('voice-audio-route-trigger')).toBeNull();
  });

  it('names the input device in the microphone tooltip', () => {
    renderComposer();
    expect(screen.getByTestId('voice-mute-toggle')).toHaveAttribute(
      'title',
      `Turn off microphone, ${DEVICE}`,
    );
  });

  it('shows the muted microphone as pressed and offers to turn it back on', () => {
    renderComposer({ muted: true });

    const toggle = screen.getByTestId('voice-mute-toggle');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    expect(toggle).toHaveAccessibleName('Turn on microphone');
  });

  it('sends the typed text on Enter', async () => {
    const user = userEvent.setup();
    const props = renderComposer({ value: 'hello there' });

    await user.click(screen.getByTestId('voice-composer-field'));
    await user.keyboard('{Enter}');

    expect(props.onSubmit).toHaveBeenCalledTimes(1);
  });

  it('toggles mute on Space only while the field is empty', async () => {
    const user = userEvent.setup();
    const empty = renderComposer();

    await user.click(screen.getByTestId('voice-composer-field'));
    await user.keyboard(' ');
    expect(empty.onToggleMute).toHaveBeenCalledTimes(1);
  });

  it('leaves Space alone once the field has text', async () => {
    const user = userEvent.setup();
    const typed = renderComposer({ value: 'draft' });

    await user.click(screen.getByTestId('voice-composer-field'));
    await user.keyboard(' ');
    expect(typed.onToggleMute).not.toHaveBeenCalled();
  });

  it('offers Send only once there is typed text, and sends with it', async () => {
    const user = userEvent.setup();
    renderComposer();
    expect(screen.queryByRole('button', { name: /send/i })).toBeNull();

    const props = renderComposer({ value: 'What is the weather?' });
    const sends = screen.getAllByRole('button', { name: /send/i });
    await user.click(sends[sends.length - 1]!);
    expect(props.onSubmit).toHaveBeenCalledTimes(1);
  });

  it('shows the model selector it is given inside the composer', () => {
    renderComposer({ modelSelector: <button type="button">Picked model</button> });
    expect(screen.getByTestId('voice-model-selector')).toHaveTextContent('Picked model');
  });

  it('does not offer to turn off a microphone the call never got', async () => {
    const user = userEvent.setup();
    const props = renderComposer({ microphone: VOICE_MICROPHONE.unavailable });

    const toggle = screen.getByTestId('voice-mute-toggle');
    expect(toggle).toHaveAccessibleName('Microphone not available');
    expect(toggle).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByLabelText('Turn off microphone')).toBeNull();
    await user.click(toggle);
    await user.click(screen.getByTestId('voice-composer-field'));
    await user.keyboard(' ');
    expect(props.onToggleMute).not.toHaveBeenCalled();
  });

  it('labels the way out as End', () => {
    renderComposer();
    expect(screen.getByTestId('voice-exit-button')).toHaveTextContent('End');
  });

  it('leaves Escape inside the model selector to the selector', async () => {
    const user = userEvent.setup();
    const props = renderComposer({ modelSelector: <input aria-label="Search models" /> });
    await user.click(screen.getByLabelText('Search models'));
    await user.keyboard('{Escape}');
    expect(props.onExit).not.toHaveBeenCalled();
  });

  it('exits on Escape and on the round close control', async () => {
    const user = userEvent.setup();
    const props = renderComposer();

    await user.click(screen.getByTestId('voice-composer-field'));
    await user.keyboard('{Escape}');
    expect(props.onExit).toHaveBeenCalledTimes(1);

    await user.click(screen.getByTestId('voice-exit-button'));
    expect(props.onExit).toHaveBeenCalledTimes(2);
  });
});
