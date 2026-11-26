import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  projectPersistedMessageMetadata,
  readPersistedInteractiveCards,
} from '@agiworkforce/cloud-contracts';
import { executeQuizTool, hasQuizIntent, quizBodyFromArgs } from './quiz-tool-service';

const ARGS = {
  title: 'Photosynthesis basics',
  questions: [
    {
      prompt: 'What is the main purpose of photosynthesis?',
      options: ['Absorb minerals', 'Store light energy as sugar', 'Release energy from sugar'],
      correct_option: 1,
      explanation: 'Plants turn light energy into chemical energy stored in glucose.',
      hint: 'Think about what plants make.',
    },
    {
      prompt: 'Which gas is released?',
      options: ['Nitrogen', 'Oxygen'],
      correct_option: 1,
      explanation: 'Splitting water releases oxygen.',
    },
  ],
};

describe('create_quiz', () => {
  it('builds a recognized quiz card with stable ids and no answers in the model text', () => {
    const outcome = executeQuizTool(ARGS, { toolCallId: 'call_q' });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.card.recognized).toBe(true);
    expect(outcome.body.questions[0]).toMatchObject({ id: 'q1', correctOptionId: 'q1o2' });
    expect(outcome.body.initialMode).toBe('quiz');
    expect(outcome.content).toContain('Do not repeat the questions');
    expect(outcome.card.fallback.text).not.toContain('glucose');
  });

  it('asks the model to fix a correct_option outside the options', () => {
    const bad = { ...ARGS, questions: [{ ...ARGS.questions[1], correct_option: 5 }] };
    const result = quizBodyFromArgs(bad);
    expect('error' in result && result.error).toContain('correct_option');
  });

  it('needs a title and a question', () => {
    expect('error' in quizBodyFromArgs({ questions: ARGS.questions })).toBe(true);
    expect('error' in quizBodyFromArgs({ title: 'x', questions: [] })).toBe(true);
  });

  it('opens as flashcards when asked', () => {
    const result = quizBodyFromArgs({ ...ARGS, initial_mode: 'flashcards' });
    expect('body' in result && result.body.initialMode).toBe('flashcards');
  });

  it('survives saving and reopening the chat', () => {
    const many = { ...ARGS, questions: Array.from({ length: 10 }, () => ARGS.questions[0]) };
    const outcome = executeQuizTool(many, { toolCallId: 'call_saved' });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const [card] = readPersistedInteractiveCards(
      projectPersistedMessageMetadata({ interactiveCards: [outcome.card] }),
    );
    expect(card?.recognized && card.kind).toBe('quiz.v1');
  });

  it('recognizes quiz requests', () => {
    expect(hasQuizIntent('Make me a 5-question quiz on photosynthesis')).toBe(true);
    expect(hasQuizIntent('flashcards for Spanish verbs')).toBe(true);
    expect(hasQuizIntent('Test me on the French revolution')).toBe(true);
    expect(hasQuizIntent('Explain photosynthesis')).toBe(false);
  });
});
