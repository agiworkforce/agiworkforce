import { describe, expect, it } from 'vitest';

import { turnFileList } from '../features/sidebar-webview/turnFiles';

const hunk = (text: string) => ({ index: 0, header: '@@ -1 +1,2 @@', text });

describe('turnFileList', () => {
  it('names each file, where it is and how many lines changed', () => {
    expect(
      turnFileList({
        files: [
          {
            path: 'src/cart/discount.ts',
            status: 'modified',
            binary: false,
            hunks: [hunk('@@ -1 +1,2 @@\n-a\n+b\n+c\n d'), hunk('@@ -9 +10 @@\n-x\n+y')],
          },
          { path: 'logo.png', status: 'added', binary: true, hunks: [] },
        ],
      }),
    ).toEqual({
      more: 0,
      files: [
        {
          path: 'src/cart/discount.ts',
          name: 'discount.ts',
          folder: 'src/cart',
          status: 'modified',
          added: 3,
          removed: 2,
          binary: false,
        },
        {
          path: 'logo.png',
          name: 'logo.png',
          folder: '',
          status: 'added',
          added: 0,
          removed: 0,
          binary: true,
        },
      ],
    });
  });

  it('says how many files it leaves out', () => {
    const files = Array.from({ length: 130 }, (_, index) => ({
      path: `${index}.ts`,
      status: 'modified' as const,
      binary: false,
      hunks: [],
    }));
    const list = turnFileList({ files });
    expect(list.files).toHaveLength(100);
    expect(list.more).toBe(30);
  });
});
