import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ClarifyQuestion } from '@agiworkforce/types';

import { ResearchAskingCard } from './ResearchAskingCard';

const QUESTIONS: ClarifyQuestion[] = [
  {
    id: 'q1',
    header: 'Region',
    question: 'Which region should the research cover?',
    options: [
      { id: 'q1o1', label: 'Europe', description: '' },
      { id: 'q1o2', label: 'North America', description: '' },
    ],
    multiSelect: false,
    isOther: true,
    isSecret: false,
  },
  {
    id: 'q2',
    header: 'Period',
    question: 'Which years matter?',
    options: [
      { id: 'q2o1', label: 'Since 2020', description: '' },
      { id: 'q2o2', label: 'Any year', description: '' },
    ],
    multiSelect: false,
    isOther: true,
    isSecret: false,
  },
];

function renderCard(overrides: Partial<Parameters<typeof ResearchAskingCard>[0]> = {}) {
  const onAnswer = vi.fn();
  const onSkip = vi.fn();
  render(
    <ResearchAskingCard
      questions={QUESTIONS}
      autoSkipSeconds={5}
      countdownActive={false}
      onAnswer={onAnswer}
      onSkip={onSkip}
      {...overrides}
    />,
  );
  return { onAnswer, onSkip };
}

describe('ResearchAskingCard', () => {
  it('sends the picked choices and an answer of the person own as guidance', () => {
    const { onAnswer } = renderCard();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Europe' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Other' })[1]!);
    fireEvent.change(screen.getByLabelText('Other: Which years matter?'), {
      target: { value: 'The last decade' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(onAnswer).toHaveBeenCalledWith(
      'Q: Which region should the research cover?\nA: Europe\n\nQ: Which years matter?\nA: The last decade',
    );
  });

  it('skips on request', () => {
    const { onSkip, onAnswer } = renderCard();
    fireEvent.click(screen.getByTestId('research-asking-skip'));
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('skips by itself when left alone, and not once the person starts answering', () => {
    vi.useFakeTimers();
    try {
      const first = renderCard({ countdownActive: true });
      expect(screen.getByTestId('research-asking-skip')).toHaveTextContent('5');
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(first.onSkip).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps waiting once a choice is made', () => {
    vi.useFakeTimers();
    try {
      const { onSkip } = renderCard({ countdownActive: true });
      fireEvent.click(screen.getByRole('button', { name: 'North America' }));
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(onSkip).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('ResearchAskingCard open question', () => {
  it('asks for a typed answer when there are no choices', () => {
    const onAnswer = vi.fn();
    render(
      <ResearchAskingCard
        questions={[
          {
            id: 'focus',
            header: 'Focus',
            question: 'What should this research focus on?',
            options: [],
            multiSelect: false,
            isOther: true,
            isSecret: false,
          },
        ]}
        autoSkipSeconds={5}
        countdownActive={false}
        onAnswer={onAnswer}
        onSkip={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Other' })).toBeNull();
    fireEvent.change(screen.getByLabelText('What should this research focus on?'), {
      target: { value: 'From Brooklyn to Midtown by 9' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onAnswer).toHaveBeenCalledWith(
      'Q: What should this research focus on?\nA: From Brooklyn to Midtown by 9',
    );
  });
});
