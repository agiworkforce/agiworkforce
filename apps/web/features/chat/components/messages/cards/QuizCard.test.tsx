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
    expect(screen.getByTestId('quiz-option-q1o2').getAttribute('aria-disabled')).toBe('true');
    // Told apart in words, not by green and red alone.
    expect(screen.getByTestId('quiz-option-q1o1').textContent).toContain('Your answer');
    expect(screen.getByTestId('quiz-option-q1o2').textContent).toContain('Correct');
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

  it('keeps the focused option focusable after an answer and ignores a second pick', () => {
    render(<QuizCard body={body} />);
    const wrong = screen.getByTestId('quiz-option-q1o1') as HTMLButtonElement;
    wrong.focus();
    fireEvent.click(wrong);
    expect(wrong.disabled).toBe(false);
    expect(document.activeElement).toBe(wrong);
    fireEvent.click(screen.getByTestId('quiz-option-q1o2'));
    expect(screen.getByTestId('quiz-feedback').textContent).toContain('Not quite');
  });

  it('lets a screen reader read the card instead of replacing it with a label', () => {
    render(<QuizCard body={body} />);
    fireEvent.click(screen.getByTestId('quiz-mode-flashcards'));
    const card = screen.getByTestId('flashcard');
    expect(card.hasAttribute('aria-label')).toBe(false);
    expect(card.textContent).toContain('Which gas is released?');
    fireEvent.click(card);
    expect(card.textContent).toContain('Oxygen');
    expect(screen.getByRole('status').textContent).toContain('Answer: Oxygen.');
  });

  it('keeps quiz answers and the flashcard position when the view is switched', () => {
    render(<QuizCard body={body} />);
    fireEvent.click(screen.getByTestId('quiz-option-q1o2'));
    fireEvent.click(screen.getByTestId('quiz-next'));
    expect(screen.getByTestId('quiz-progress').textContent).toBe('Question 2 of 2');

    fireEvent.click(screen.getByTestId('quiz-mode-flashcards'));
    fireEvent.click(screen.getByText('Next'));
    fireEvent.click(screen.getByTestId('quiz-mode-quiz'));
    expect(screen.getByTestId('quiz-progress').textContent).toBe('Question 2 of 2');

    fireEvent.click(screen.getByTestId('quiz-mode-flashcards'));
    expect(screen.getByTestId('flashcard').textContent).toContain('Which pigment absorbs light?');
  });

  it('goes back to a question already answered, keeping its answer, and forward again', () => {
    render(<QuizCard body={body} />);
    expect(screen.queryByTestId('quiz-previous')).toBeNull();
    fireEvent.click(screen.getByTestId('quiz-option-q1o1'));
    fireEvent.click(screen.getByTestId('quiz-next'));
    expect(screen.getByTestId('quiz-progress').textContent).toBe('Question 2 of 2');

    fireEvent.click(screen.getByTestId('quiz-previous'));
    expect(screen.getByTestId('quiz-progress').textContent).toBe('Question 1 of 2');
    expect(screen.getByTestId('quiz-option-q1o1').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('quiz-feedback').textContent).toContain('Not quite');
    expect((screen.getByTestId('quiz-next') as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByTestId('quiz-next'));
    expect(screen.getByTestId('quiz-progress').textContent).toBe('Question 2 of 2');
  });
});
