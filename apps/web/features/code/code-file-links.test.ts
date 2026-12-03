import { describe, expect, it } from 'vitest';
import {
  codeFileHref,
  codeFilePathFromHref,
  linkTouchedFiles,
  touchedPathForMention,
} from './code-file-links';

const TOUCHED = ['hello.py', 'src/app/main.ts'];

describe('touchedPathForMention', () => {
  it('matches the same file named by a longer or a shorter path', () => {
    expect(touchedPathForMention('hello.py', TOUCHED)).toBe('hello.py');
    expect(touchedPathForMention('/home/user/hello.py', TOUCHED)).toBe('hello.py');
    expect(touchedPathForMention('sandbox:/home/user/hello.py', TOUCHED)).toBe('hello.py');
    expect(touchedPathForMention('main.ts', TOUCHED)).toBe('src/app/main.ts');
    expect(touchedPathForMention('other.py', TOUCHED)).toBeNull();
  });
});

describe('linkTouchedFiles', () => {
  it('links a bare mention, a code span and a link the agent wrote', () => {
    const text = [
      'I created hello.py and `src/app/main.ts`.',
      'See [the script](/home/user/hello.py) or [docs](https://example.com/hello.py).',
    ].join('\n');
    const linked = linkTouchedFiles(text, TOUCHED);

    expect(linked).toContain(`[hello.py](${codeFileHref('hello.py')})`);
    expect(linked).toContain(`[\`src/app/main.ts\`](${codeFileHref('src/app/main.ts')})`);
    expect(linked).toContain(`[the script](${codeFileHref('hello.py')})`);
    expect(linked).toContain('[docs](https://example.com/hello.py)');
  });

  it('leaves code fences, other files and bare urls alone', () => {
    const text = [
      '```py',
      'open("hello.py")',
      '```',
      'Ran other.py at https://example.com/hello.py',
    ].join('\n');

    expect(linkTouchedFiles(text, TOUCHED)).toBe(text);
  });

  it('links nothing when the turn touched no file', () => {
    expect(linkTouchedFiles('I wrote hello.py', [])).toBe('I wrote hello.py');
  });

  it('round-trips a path through its link', () => {
    expect(codeFilePathFromHref(codeFileHref('a b/c.ts'))).toBe('a b/c.ts');
    expect(codeFilePathFromHref('https://example.com')).toBeNull();
    expect(codeFilePathFromHref(null)).toBeNull();
  });
});
