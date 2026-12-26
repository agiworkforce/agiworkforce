import { describe, expect, it } from 'vitest';
import { projectAnswerFileName } from '../project-answer-save';

describe('the file an answer is saved to a project as', () => {
  it('tells two answers of one chat apart, and names one answer the same every time', () => {
    const first = projectAnswerFileName('Trip', '0d1f0f6e-0000-4000-8000-00000000aaaa');
    const second = projectAnswerFileName('Trip', '0d1f0f6e-0000-4000-8000-00000000bbbb');
    expect(first).toBe('Answer from Trip (0000aaaa).md');
    expect(second).not.toBe(first);
    expect(projectAnswerFileName('Trip', '0d1f0f6e-0000-4000-8000-00000000aaaa')).toBe(first);
    expect(projectAnswerFileName(null, 'msg-1')).toBe('Saved answer (msg1).md');
  });
});
