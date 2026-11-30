import type { QuizCardBody } from '@agiworkforce/types';
import { render, screen, userEvent } from '@testing-library/react-native';
import { QuizCard } from '../QuizCard';

const BODY: QuizCardBody = {
  title: 'Orbit quiz',
  description: 'Review the planets.',
  initialMode: 'quiz',
  questions: [
    {
      id: 'constructor',
      prompt: 'Which is closest to the Sun?',
      options: [
        { id: 'mercury', text: 'Mercury' },
        { id: 'earth', text: 'Earth' },
      ],
      correctOptionId: 'mercury',
      explanation: 'Mercury has the smallest orbit.',
      hint: 'Think of the shortest year.',
    },
    {
      id: 'largest',
      prompt: 'Which is the largest planet?',
      options: [
        { id: 'jupiter', text: 'Jupiter' },
        { id: 'saturn', text: 'Saturn' },
      ],
      correctOptionId: 'jupiter',
      explanation: 'Jupiter has the greatest diameter.',
    },
  ],
};

describe('QuizCard', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('reveals feedback, locks each answer, scores the quiz, and starts over', async () => {
    const user = userEvent.setup();
    render(<QuizCard body={BODY} />);

    expect(screen.getByRole('header', { name: 'Orbit quiz' })).toBeOnTheScreen();
    expect(screen.getByText('Review the planets.')).toBeOnTheScreen();
    expect(screen.getByRole('tab', { name: 'Quiz' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    await user.press(screen.getByRole('button', { name: 'Show a hint' }));
    expect(screen.getByText('Hint: Think of the shortest year.')).toBeOnTheScreen();

    await user.press(screen.getByRole('radio', { name: 'Earth' }));
    expect(screen.getByText('Not quite. The answer is Mercury.')).toBeOnTheScreen();
    expect(screen.getByText('Mercury has the smallest orbit.')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Earth' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Mercury' })).toBeDisabled();
    await user.press(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByText('Question 2 of 2')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'See score' })).toBeDisabled();
    await user.press(screen.getByRole('radio', { name: 'Jupiter' }));
    expect(screen.getByText('Correct.')).toBeOnTheScreen();
    expect(
      screen.getByRole('button', { name: 'See score' }).props.accessibilityState.disabled,
    ).toBe(false);
    await user.press(screen.getByRole('button', { name: 'See score' }));
    expect(screen.getByRole('header', { name: '1 / 2' })).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Question 1 of 2')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Show a hint' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });

  it('starts in flashcard mode, flips answers, wraps navigation, and switches to the quiz', async () => {
    const user = userEvent.setup();
    render(<QuizCard body={{ ...BODY, initialMode: 'flashcards' }} />);

    expect(screen.getByRole('tab', { name: 'Flashcards' })).toBeSelected();
    expect(screen.getByText('Card 1 of 2')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: /Show the answer/ }));
    expect(screen.getByText('Mercury')).toBeOnTheScreen();
    expect(screen.getByText('Mercury has the smallest orbit.')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Previous' }));
    expect(screen.getByText('Card 2 of 2')).toBeOnTheScreen();
    expect(screen.getByText('Which is the largest planet?')).toBeOnTheScreen();
    expect(screen.queryByText('Jupiter')).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Card 1 of 2')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /Show the answer/ })).toBeEnabled();

    await user.press(screen.getByRole('tab', { name: 'Quiz' }));
    expect(screen.getByRole('tab', { name: 'Quiz' })).toBeSelected();
    expect(screen.getByText('Question 1 of 2')).toBeOnTheScreen();
    expect(screen.getByRole('radio', { name: 'Mercury' })).toBeEnabled();
  });
});
