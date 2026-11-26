import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { QuizCardBody } from '@agiworkforce/types';
import { QuizCard } from './QuizCard';

afterEach(cleanup);

const body: QuizCardBody = {
  title: 'Photosynthesis basics',
  initialMode: 'quiz',
  questions: [
    {
      id: 'q1',
      prompt: 'Which gas is released?',
      options: [
        { id: 'q1o1', text: 'Nitrogen' },
        { id: 'q1o2', text: 'Oxygen' },
      ],
      correctOptionId: 'q1o2',
      explanation: 'Splitting water releases oxygen.',
      hint: 'You breathe it.',
    },
    {
      id: 'q2',
      prompt: 'Which pigment absorbs light?',
      options: [
        { id: 'q2o1', text: 'Chlorophyll' },
        { id: 'q2o2', text: 'Melanin' },
      ],
      correctOptionId: 'q2o1',
      explanation: 'Chlorophyll absorbs red and blue light.',
    },
  ],
};

describe('QuizCard', () => {
  it('grades each answer, explains it and totals the score', () => {
    render(<QuizCard body={body} />);
    expect(screen.getByTestId('quiz-progress').textContent).toBe('Question 1 of 2');
    expect((screen.getByTestId('quiz-next') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('Show a hint'));
    expect(screen.getByText('Hint: You breathe it.')).toBeTruthy();

    fireEvent.click(screen.getByTestId('quiz-option-q1o1'));
    expect(screen.getByTestId('quiz-feedback').textContent).toContain(
      'Not quite. The answer is Oxygen.',
    );
    expect((screen.getByTestId('quiz-option-q1o2') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('quiz-next'));

    fireEvent.click(screen.getByTestId('quiz-option-q2o1'));
    expect(screen.getByTestId('quiz-feedback').textContent).toContain('Correct.');
    fireEvent.click(screen.getByText('See score'));
    expect(screen.getByTestId('quiz-score').textContent).toContain('1 / 2');

    fireEvent.click(screen.getByText('Try again'));
    expect(screen.getByTestId('quiz-progress').textContent).toBe('Question 1 of 2');
  });

  it('turns cards over in flashcard mode', () => {
    render(<QuizCard body={body} />);
    fireEvent.click(screen.getByTestId('quiz-mode-flashcards'));
    const card = screen.getByTestId('flashcard');
    expect(card.textContent).toContain('Which gas is released?');
    fireEvent.click(card);
    expect(screen.getByTestId('flashcard').textContent).toContain('Oxygen');
    fireEvent.click(screen.getByText('Next'));
    expect(screen.getByTestId('flashcard').textContent).toContain('Which pigment absorbs light?');
  });
});
