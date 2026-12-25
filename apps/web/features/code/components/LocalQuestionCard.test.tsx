import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LocalQuestionCard } from './LocalQuestionCard';
import type { LocalQuestion } from '../local-code';
import { PROMPT_KEY_GUARD_MS } from '../prompt-keys';

let requests = 0;

function threeQuestions(): LocalQuestion {
  requests += 1;
  return {
    turnId: 'turn-1',
    requestId: `ask-${requests}`,
    question: 'Everything, as text',
    questions: [
      {
        id: 'q1',
        header: 'Failed deliveries',
        question: 'What should happen after the fifth failed try?',
        multiSelect: false,
        options: [
          { label: 'Keep it', description: 'You can send it again.' },
          { label: 'Delete it' },
        ],
      },
      {
        id: 'q2',
        header: 'Tests',
        question: 'Which cases should the tests cover?',
        multiSelect: true,
        options: [{ label: 'One failure' }, { label: 'Five failures' }, { label: 'Two at once' }],
      },
      { id: 'q3', question: 'Anything else?', multiSelect: false, options: [] },
    ],
  };
}

function textOnly(question = 'Which branch?'): LocalQuestion {
  requests += 1;
  return { turnId: 'turn-1', requestId: `ask-${requests}`, question };
}

function renderCard(question: LocalQuestion, props = {}) {
  const onAnswer = vi.fn(async () => {});
  const view = render(
    <LocalQuestionCard question={question} waiting={0} onAnswer={onAnswer} {...props} />,
  );
  return { onAnswer, ...view };
}

const button = (name: string) => screen.getByRole('button', { name });
const own = () => screen.getByRole('textbox', { name: 'Your answer' });
const pastTheGuard = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, PROMPT_KEY_GUARD_MS + 20));
  });

afterEach(() => {
  vi.useRealTimers();
});

describe('LocalQuestionCard steps', () => {
  it('walks several questions and sends every answer at the last step only', async () => {
    const user = userEvent.setup();
    const asked = threeQuestions();
    const { onAnswer } = renderCard(asked);

    expect(screen.getByText('Failed deliveries')).toBeInTheDocument();
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
    expect(button('Next')).toBeDisabled();
    expect(button('Previous')).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Keep it' })).toHaveAccessibleDescription(
      'You can send it again.',
    );

    await user.click(screen.getByRole('radio', { name: 'Keep it' }));
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
    await user.click(button('Next'));

    await user.click(screen.getByRole('checkbox', { name: 'One failure' }));
    await user.click(screen.getByRole('checkbox', { name: 'Two at once' }));
    await user.click(button('Next'));

    await user.type(own(), '  Log every retry ');
    expect(onAnswer).not.toHaveBeenCalled();
    await user.click(button('Send answers'));

    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith(asked, {
      q1: ['Keep it'],
      q2: ['One failure', 'Two at once'],
      q3: ['Log every retry'],
    });
  });

  it('goes back to an earlier answer and keeps the later ones', async () => {
    const user = userEvent.setup();
    const { onAnswer } = renderCard(threeQuestions());
    await user.click(screen.getByRole('radio', { name: 'Keep it' }));
    await user.click(button('Next'));
    await user.click(screen.getByRole('checkbox', { name: 'Five failures' }));
    await user.click(button('Previous'));

    expect(screen.getByRole('radio', { name: 'Keep it' })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: 'Delete it' }));
    await user.click(button('Next'));
    expect(screen.getByRole('checkbox', { name: 'Five failures' })).toBeChecked();
    await user.click(button('Next'));
    await user.click(button('Skip'));

    expect(onAnswer).toHaveBeenCalledWith(expect.anything(), {
      q1: ['Delete it'],
      q2: ['Five failures'],
    });
  });

  it('puts words typed over ticked options in their place, and a tick back over the words', async () => {
    const user = userEvent.setup();
    const { onAnswer } = renderCard(threeQuestions());
    await user.click(button('Skip'));
    await user.click(screen.getByRole('checkbox', { name: 'One failure' }));
    await user.type(own(), 'A slow server');
    expect(screen.getByRole('checkbox', { name: 'One failure' })).not.toBeChecked();

    await user.click(screen.getByRole('checkbox', { name: 'Two at once' }));
    expect(own()).toHaveValue('');
    await user.type(own(), 'A slow server');
    await user.click(button('Next'));
    await user.click(button('Skip'));

    expect(onAnswer).toHaveBeenCalledWith(expect.anything(), { q2: ['A slow server'] });
  });

  it('sends no answer at all when every question is skipped', async () => {
    const user = userEvent.setup();
    const { onAnswer } = renderCard(threeQuestions());
    await user.click(button('Skip'));
    await user.click(button('Skip'));
    await user.click(button('Skip'));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    expect(onAnswer).toHaveBeenCalledWith(expect.anything(), null);
  });

  it('answers in plain words a CLI that sends only text', async () => {
    const user = userEvent.setup();
    const asked = textOnly();
    const { onAnswer } = renderCard(asked);
    expect(screen.queryByText(/of 1/)).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
    await user.type(own(), 'main{Enter}');
    expect(onAnswer).toHaveBeenCalledWith(asked, 'main');
  });

  it('offers Stop only when the turn can be stopped from here', async () => {
    const user = userEvent.setup();
    const onStop = vi.fn();
    const { rerender, onAnswer } = renderCard(textOnly(), { onStop });
    await user.click(button('Stop'));
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onAnswer).not.toHaveBeenCalled();
    rerender(<LocalQuestionCard question={textOnly()} waiting={0} onAnswer={onAnswer} />);
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
  });
});

describe('LocalQuestionCard drafts', () => {
  it('survive folding', async () => {
    const user = userEvent.setup();
    const onFoldedChange = vi.fn();
    renderCard(threeQuestions(), { onFoldedChange });
    await user.click(screen.getByRole('radio', { name: 'Delete it' }));
    await user.click(button('Fold the question'));
    expect(onFoldedChange).toHaveBeenLastCalledWith(true);
    expect(screen.queryByRole('radio')).toBeNull();
    expect(
      screen
        .getAllByText('What should happen after the fifth failed try?')
        .some((line) => line.closest('[hidden]') === null),
    ).toBe(true);

    await user.click(button('Show the question'));
    expect(onFoldedChange).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole('radio', { name: 'Delete it' })).toBeChecked();
  });

  it('survive a second question arriving, and the card leaving and coming back', async () => {
    const user = userEvent.setup();
    const asked = threeQuestions();
    const { rerender, unmount } = renderCard(asked);
    await user.click(screen.getByRole('radio', { name: 'Keep it' }));
    await user.click(button('Next'));
    await user.type(own(), 'half an ans');
    rerender(<LocalQuestionCard question={asked} waiting={1} onAnswer={vi.fn()} />);
    expect(own()).toHaveValue('half an ans');
    expect(screen.getByText('1 more question is waiting.')).toBeInTheDocument();

    unmount();
    renderCard(asked);
    expect(screen.getByText('2 of 3')).toBeInTheDocument();
    expect(own()).toHaveValue('half an ans');
  });
});

describe('LocalQuestionCard keyboard', () => {
  it('picks with number keys, moves with arrows and sends nothing before the last Enter', async () => {
    const user = userEvent.setup();
    const { onAnswer } = renderCard(threeQuestions());
    await pastTheGuard();
    await user.keyboard('2');
    expect(screen.getByRole('radio', { name: 'Delete it' })).toBeChecked();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('radio', { name: 'Keep it' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Keep it' })).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(screen.getByText('2 of 3')).toBeInTheDocument();
    await pastTheGuard();
    await user.keyboard('1');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('checkbox', { name: 'Five failures' })).toHaveFocus();
    expect(screen.getByRole('checkbox', { name: 'Five failures' })).not.toBeChecked();
    await user.keyboard('3');
    expect(onAnswer).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');

    await pastTheGuard();
    expect(own()).toHaveFocus();
    await user.keyboard('1 more thing{Enter}');
    expect(onAnswer).toHaveBeenCalledWith(expect.anything(), {
      q1: ['Keep it'],
      q2: ['One failure', 'Two at once'],
      q3: ['1 more thing'],
    });
  });

  it('leaves every key to the message box while the reader is in it', async () => {
    const asked = threeQuestions();
    const onAnswer = vi.fn(async () => {});
    render(
      <>
        <textarea aria-label="Composer" />
        <LocalQuestionCard question={asked} waiting={0} onAnswer={onAnswer} />
      </>,
    );
    await pastTheGuard();
    const composer = screen.getByRole('textbox', { name: 'Composer' });
    composer.focus();
    fireEvent.keyDown(composer, { key: '1' });
    fireEvent.keyDown(composer, { key: 'Enter' });
    expect(screen.getByRole('radio', { name: 'Keep it' })).not.toBeChecked();
    expect(screen.getByText('1 of 3')).toBeInTheDocument();
  });

  it('ignores an Enter pressed as the next question appears', async () => {
    const user = userEvent.setup();
    const { onAnswer } = renderCard(threeQuestions());
    await user.click(screen.getByRole('radio', { name: 'Keep it' }));
    await user.click(button('Next'));
    await user.click(screen.getByRole('checkbox', { name: 'One failure' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
    expect(screen.getByText('2 of 3')).toBeInTheDocument();
    expect(onAnswer).not.toHaveBeenCalled();
  });
});

describe('LocalQuestionCard focus', () => {
  it('takes the focus when the reader is idle, and not while they are in a field', () => {
    const { unmount } = renderCard(threeQuestions());
    expect(screen.getByTestId('local-question')).toHaveFocus();
    unmount();

    render(<textarea aria-label="Composer" />);
    const composer = screen.getByRole('textbox', { name: 'Composer' });
    composer.focus();
    renderCard(threeQuestions());
    expect(composer).toHaveFocus();
  });

  it('takes the focus from a message box the page has just hidden', () => {
    const { container } = render(
      <div>
        <textarea aria-label="Composer" />
      </div>,
    );
    const composer = screen.getByRole('textbox', { name: 'Composer' });
    composer.focus();
    container.firstElementChild!.setAttribute('hidden', '');
    renderCard(threeQuestions());
    expect(screen.getByTestId('local-question')).toHaveFocus();
  });

  it('hands the focus back when it closes', async () => {
    const user = userEvent.setup();
    function Page() {
      const [open, setOpen] = useState(true);
      const [asked] = useState(textOnly);
      return (
        <>
          <textarea aria-label="Composer" id="composer" />
          {open && (
            <LocalQuestionCard
              question={asked}
              waiting={0}
              onAnswer={async () => setOpen(false)}
              onReturnFocus={() => document.getElementById('composer')?.focus()}
            />
          )}
        </>
      );
    }
    render(<Page />);
    await user.type(own(), 'main');
    await user.click(button('Send answer'));
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Composer' })).toHaveFocus());
  });

  it('tells a screen reader that a question arrived', async () => {
    renderCard(threeQuestions());
    expect(
      await screen.findByText(
        'The agent has a question. What should happen after the fifth failed try?',
      ),
    ).toHaveAttribute('aria-live', 'polite');
  });
});
