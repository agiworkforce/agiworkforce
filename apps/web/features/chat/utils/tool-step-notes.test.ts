import { describe, expect, it } from 'vitest';

import { splitToolStepNotes } from './tool-step-notes';

const OPENING = "I'll check your calendar and Gmail for November 23-29.";
const ANSWER = '**You have no interviews this week.** One is booked for next Tuesday.';

describe('splitToolStepNotes', () => {
  it('moves the sentence written before the first tool step out of the answer', () => {
    const content = `${OPENING}${ANSWER}`;
    expect(splitToolStepNotes(content, [OPENING.length])).toEqual({
      notes: [OPENING],
      answer: ANSWER,
    });
  });

  it('keeps a short note written between two tool steps', () => {
    const note = 'Your calendar is clear, so I am checking recruiter emails next.';
    const content = `${OPENING} ${note}\n${ANSWER}`;
    const split = splitToolStepNotes(content, [OPENING.length, OPENING.length + 1 + note.length]);
    expect(split.notes).toEqual([OPENING, note]);
    expect(split.answer).toBe(ANSWER);
  });

  it('leaves the reply alone when there are no offsets', () => {
    expect(splitToolStepNotes(ANSWER, undefined)).toEqual({ notes: [], answer: ANSWER });
  });

  it('leaves the reply alone when the text before a step is answer content', () => {
    const list = '## Results\n- one\n- two';
    const content = `${list}\n${ANSWER}`;
    expect(splitToolStepNotes(content, [list.length])).toEqual({ notes: [], answer: content });
  });

  it('leaves the reply alone when the text before a step is long', () => {
    const long = 'word '.repeat(120).trim();
    const content = `${long}${ANSWER}`;
    expect(splitToolStepNotes(content, [long.length]).notes).toEqual([]);
  });

  it('ignores an offset of zero, which means the step ran before any text', () => {
    expect(splitToolStepNotes(ANSWER, [0])).toEqual({ notes: [], answer: ANSWER });
  });

  it('folds every paragraph written before the last step, even when a step between them left no offset', () => {
    const first =
      "I'll check Micro Center's Mac Studio pricing for Cyber Monday, November 30, 2026.";
    const second =
      "Micro Center's own Mac comparison page lists sale prices for every configuration, so I'll open it to get the full set.";
    const third =
      "Micro Center's pages won't load directly, so I'll search for its M5 Ultra pricing and any current base-model price.";
    const content = `${first}\n\n${second}\n\n${third}`;
    expect(splitToolStepNotes(content, [first.length, content.length])).toEqual({
      notes: [first, second, third],
      answer: '',
    });
  });

  it('merges cuts from more than one list of offsets', () => {
    const note = 'The calendar is clear, so I am opening the recruiter email.';
    const content = `${OPENING}\n\n${note}\n\n${ANSWER}`;
    const noteEnd = OPENING.length + 2 + note.length;
    expect(splitToolStepNotes(content, [OPENING.length], [noteEnd])).toEqual({
      notes: [OPENING, note],
      answer: ANSWER,
    });
  });
});
