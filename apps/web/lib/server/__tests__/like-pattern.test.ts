import { describe, expect, it } from 'vitest';

import { likeContaining } from '../like-pattern';

describe('likeContaining', () => {
  it('wraps the query in wildcards', () => {
    expect(likeContaining('trip plan')).toBe('%trip plan%');
  });

  it('makes % and _ in the query literal, and escapes the escape character', () => {
    expect(likeContaining('100%')).toBe('%100\\%%');
    expect(likeContaining('my_file')).toBe('%my\\_file%');
    expect(likeContaining('C:\\notes')).toBe('%C:\\\\notes%');
  });
});
