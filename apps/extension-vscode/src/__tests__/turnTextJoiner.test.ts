import { describe, expect, it } from 'vitest';
import { TurnTextJoiner } from '../features/chat/turnTextJoiner';

describe('TurnTextJoiner', () => {
  it('opens the text after a tool call on its own paragraph', () => {
    const joiner = new TurnTextJoiner();
    const shown = [joiner.next('I will look at the main entry point.')];
    joiner.noteActivity();
    shown.push(joiner.next('This project is a task list.'));

    expect(shown.join('')).toBe(
      'I will look at the main entry point.\n\nThis project is a task list.',
    );
  });

  it('adds only the missing newline when one is already there', () => {
    const joiner = new TurnTextJoiner();
    joiner.next('Reading the file.\n');
    joiner.noteActivity();

    expect(joiner.next('Done.')).toBe('\nDone.');
  });

  it('adds nothing when the text already has a paragraph break', () => {
    const joiner = new TurnTextJoiner();
    joiner.next('Reading the file.\n\n');
    joiner.noteActivity();

    expect(joiner.next('Done.')).toBe('Done.');
  });

  it('keeps the model spacing inside one segment, with or without a tool call before it', () => {
    const joiner = new TurnTextJoiner();
    expect(joiner.next('The ')).toBe('The ');
    expect(joiner.next('answer')).toBe('answer');
    joiner.noteActivity();
    expect(joiner.next('is')).toBe('\n\nis');
    expect(joiner.next(' forty-two')).toBe(' forty-two');
  });

  it('does not start the turn with a break, and does not break before the first text after several calls', () => {
    const joiner = new TurnTextJoiner();
    joiner.noteActivity();
    joiner.noteActivity();

    expect(joiner.next('First words.')).toBe('First words.');
  });

  it('carries a pending break over whitespace-only deltas', () => {
    const joiner = new TurnTextJoiner();
    joiner.next('Checking.');
    joiner.noteActivity();

    expect(joiner.next(' ')).toBe(' ');
    expect(joiner.next('Found it.')).toBe('\n\nFound it.');
  });

  it('continues a resumed answer from the text already shown', () => {
    const joiner = new TurnTextJoiner('Partial answer so far');
    joiner.noteActivity();

    expect(joiner.next('and more')).toBe('\n\nand more');
  });
});
