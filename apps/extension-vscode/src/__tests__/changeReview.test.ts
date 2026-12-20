import { describe, expect, it } from 'vitest';
import { buildChangeReviewPrompt, CHANGE_REVIEW_SCOPES } from '../features/editor-utilities';

// E2: review of uncommitted, staged and branch changes, beside the selection review.
describe('reviewing local changes', () => {
  it('reads exactly the scope asked for and never edits', () => {
    const staged = buildChangeReviewPrompt('staged');
    const uncommitted = buildChangeReviewPrompt('uncommitted');
    const branch = buildChangeReviewPrompt('branch');
    if (!staged.ok || !uncommitted.ok || !branch.ok) throw new Error('prompt refused');
    expect(staged.prompt).toContain('git diff --cached');
    expect(staged.prompt).toContain('ignore unstaged edits');
    expect(uncommitted.prompt).toContain('git diff HEAD');
    expect(uncommitted.prompt).toContain('untracked');
    expect(branch.prompt).toContain('git merge-base HEAD');
    for (const prompt of [staged.prompt, uncommitted.prompt, branch.prompt]) {
      expect(prompt).toContain('Do not edit files.');
    }
  });

  it('offers every scope in the picker', () => {
    expect(CHANGE_REVIEW_SCOPES.map((entry) => entry.scope)).toEqual([
      'uncommitted',
      'staged',
      'branch',
    ]);
  });
});
