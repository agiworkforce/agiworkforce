import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';

import { Keyboard } from 'react-native';
import * as coordinator from '@/src/features/onboarding/promptCoordinator';

type Coordinator = typeof coordinator;

beforeEach(() => {
  coordinator.__resetPromptQueueForTests();
});

afterEach(() => jest.restoreAllMocks());

function Prompt({
  id,
  wants,
}: {
  id: Parameters<Coordinator['usePromptTurn']>[0];
  wants: boolean;
}) {
  const shown = coordinator.usePromptTurn(id, wants);
  return shown ? <Text>{id}</Text> : null;
}

function Hold({ active }: { active: boolean }) {
  coordinator.usePromptHold(active);
  return null;
}

describe('first-run prompt queue', () => {
  it('shows one prompt at a time and the next only after the first closes', () => {
    const screen = render(
      <>
        <Prompt id="library-tip" wants />
        <Prompt id="terms-notice" wants />
      </>,
    );
    expect(screen.queryByText('library-tip')).not.toBeNull();
    expect(screen.queryByText('terms-notice')).toBeNull();

    screen.rerender(
      <>
        <Prompt id="library-tip" wants={false} />
        <Prompt id="terms-notice" wants />
      </>,
    );
    expect(screen.queryByText('library-tip')).toBeNull();
    expect(screen.queryByText('terms-notice')).not.toBeNull();
  });

  it('lets the most important waiting prompt through first when the screen frees up', () => {
    const screen = render(
      <>
        <Hold active />
        <Prompt id="library-tip" wants />
        <Prompt id="terms-notice" wants />
      </>,
    );
    expect(screen.queryByText('library-tip')).toBeNull();
    expect(screen.queryByText('terms-notice')).toBeNull();
    screen.rerender(
      <>
        <Hold active={false} />
        <Prompt id="library-tip" wants />
        <Prompt id="terms-notice" wants />
      </>,
    );
    expect(screen.queryByText('terms-notice')).not.toBeNull();
    expect(screen.queryByText('library-tip')).toBeNull();
  });

  it('keeps a prompt back while a sheet or a required question is open', () => {
    const screen = render(
      <>
        <Hold active />
        <Prompt id="library-tip" wants />
      </>,
    );
    expect(screen.queryByText('library-tip')).toBeNull();

    screen.rerender(
      <>
        <Hold active={false} />
        <Prompt id="library-tip" wants />
      </>,
    );
    expect(screen.queryByText('library-tip')).not.toBeNull();
  });

  it('lets a prompt already on screen stay when a hold starts after it', () => {
    const screen = render(
      <>
        <Prompt id="library-tip" wants />
        <Hold active={false} />
      </>,
    );
    expect(screen.queryByText('library-tip')).not.toBeNull();
    screen.rerender(
      <>
        <Prompt id="library-tip" wants />
        <Hold active />
      </>,
    );
    expect(screen.queryByText('library-tip')).not.toBeNull();
  });

  it('never offers a setting in the session an account was set up in', () => {
    coordinator.markAccountSetUpThisSession();
    const screen = render(<Prompt id="app-lock-offer" wants />);
    expect(screen.queryByText('app-lock-offer')).toBeNull();
  });

  it('makes at most one offer per app session', () => {
    const screen = render(
      <>
        <Prompt id="continuity-intro" wants />
        <Prompt id="app-lock-offer" wants />
      </>,
    );
    expect(screen.queryByText('continuity-intro')).not.toBeNull();
    screen.rerender(
      <>
        <Prompt id="continuity-intro" wants={false} />
        <Prompt id="app-lock-offer" wants />
      </>,
    );
    expect(screen.queryByText('app-lock-offer')).toBeNull();
  });

  it('presents a waiting notice once the hold in front of it ends, exactly once', () => {
    const present = jest.fn();
    const release = coordinator.holdPrompts('stream');
    coordinator.presentWhenIdle('terms-notice', present);
    coordinator.presentWhenIdle('terms-notice', present);
    expect(present).not.toHaveBeenCalled();

    act(() => release());
    expect(present).toHaveBeenCalledTimes(1);

    const screen = render(<Prompt id="library-tip" wants />);
    expect(screen.queryByText('library-tip')).not.toBeNull();
  });

  it('holds the queue while the keyboard is up', () => {
    const listeners: Record<string, () => void> = {};
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((
      event: string,
      listener: () => void,
    ) => {
      listeners[event] = listener;
      return { remove: jest.fn() };
    }) as never);
    function Signals() {
      coordinator.usePromptCoordinatorSignals();
      return null;
    }
    render(<Signals />);
    act(() => listeners['keyboardDidShow']?.());

    const present = jest.fn();
    coordinator.presentWhenIdle('release-update', present);
    expect(present).not.toHaveBeenCalled();

    act(() => listeners['keyboardDidHide']?.());
    expect(present).toHaveBeenCalledTimes(1);
  });
});
