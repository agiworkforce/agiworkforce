import { describe, expect, it } from 'vitest';
import { placeCodeBlock } from '../platform/codeBlockPlacement';

const TASK_LIST = [
  'class TaskList {',
  '  #tasks = [];',
  '',
  '  add(title) {',
  '    this.#tasks.push({ title, done: false });',
  '  }',
  '',
  '  count() {',
  '    return this.#tasks.length;',
  '  }',
  '',
  '  clear() {',
  '    this.#tasks = [];',
  '  }',
  '}',
];

describe('placeCodeBlock', () => {
  it('replaces only the method a partial block names, not the whole selection', () => {
    const placement = placeCodeBlock(
      TASK_LIST,
      'count() {\n  return this.#tasks.filter((task) => !task.done).length;\n}',
    );

    expect(placement).toEqual({
      kind: 'replace-lines',
      startLine: 7,
      endLine: 9,
      newText: '  count() {\n    return this.#tasks.filter((task) => !task.done).length;\n  }',
    });
  });

  it('matches a one-line method written on one line', () => {
    const placement = placeCodeBlock(TASK_LIST, 'count() { return this.#tasks.length; }');

    expect(placement).toMatchObject({ kind: 'replace-lines', startLine: 7, endLine: 9 });
  });

  it('replaces the whole selection when the block is the thing selected', () => {
    const placement = placeCodeBlock(TASK_LIST, 'class TaskList {\n  #items = [];\n}');

    expect(placement).toEqual({ kind: 'replace-selection' });
  });

  it('inserts a small block that names nothing in a large selection instead of replacing it', () => {
    expect(
      placeCodeBlock(TASK_LIST, 'remove(index) {\n  this.#tasks.splice(index, 1);\n}', true),
    ).toEqual({
      kind: 'insert',
    });
  });

  it('keeps select-then-replace for a rewrite of the selection', () => {
    const selected = ['function total(items) {', '  let sum = 0;', '  return sum;', '}'];

    expect(
      placeCodeBlock(selected, 'const total = (items) =>\n  items.reduce((a, b) => a + b, 0);'),
    ).toEqual({ kind: 'replace-selection' });
  });

  it('does not guess between two places with the same name, and inserts for review instead', () => {
    const selected = [
      'a() {',
      '  one();',
      '}',
      '',
      'a() {',
      '  two();',
      '}',
      '',
      'b() {}',
      '',
      'c() {}',
    ];

    expect(placeCodeBlock(selected, 'a() {\n  three();\n}', true)).toEqual({ kind: 'insert' });
  });

  it('finds an indented Python block by indentation', () => {
    const selected = [
      'class Tasks:',
      '    def add(self, title):',
      '        self.items.append(title)',
      '',
      '    def count(self):',
      '        return len(self.items)',
      '',
      '    def clear(self):',
      '        self.items = []',
    ];

    expect(placeCodeBlock(selected, 'def count(self):\n    return len(set(self.items))')).toEqual({
      kind: 'replace-lines',
      startLine: 4,
      endLine: 5,
      newText: '    def count(self):\n        return len(set(self.items))',
    });
  });

  it('treats a single selected line as the replacement the person chose', () => {
    expect(placeCodeBlock(['const a = 1;'], 'const a = 2;')).toEqual({ kind: 'replace-selection' });
  });

  it('keeps select-then-replace for a partial selection even when the rewrite is short and renamed', () => {
    const twelve = [
      'function total(items) {',
      '  let sum = 0;',
      '  for (const item of items) {',
      '    if (item.skip) continue;',
      '    sum += item.price;',
      '  }',
      '  if (sum < 0) sum = 0;',
      '  return sum;',
      '}',
      '',
      '// end',
      '',
    ];

    expect(
      placeCodeBlock(
        twelve,
        'const sumPrices = (items) =>\n  items.reduce((a, i) => a + i.price, 0);\n',
      ),
    ).toEqual({ kind: 'replace-selection' });
  });
});
