import { describe, expect, it } from 'vitest';
import { planningDirective } from './research-planning';

describe('planningDirective', () => {
  it('tells the model to ask for facts only the person has and not for general questions', () => {
    const directive = planningDirective([], true);
    expect(directive).toContain('Ask when the best answer turns on a fact only the person has');
    expect(directive).toContain('Do not ask when the question is general');
    expect(directive).toContain('Never ask about format, length, tone or depth');
  });

  it('never asks again once the person has answered', () => {
    const directive = planningDirective([], false);
    expect(directive).toContain('already answered');
    expect(directive).not.toContain('Ask when');
  });
});
