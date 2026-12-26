import { describe, expect, it } from 'vitest';

import { safeTail, safeText, safeTextOrNull } from '../safe-text';

describe('text a runner sends, made fit to store', () => {
  it('removes a secret the cut would have split', () => {
    const secret = `ghp_${'a'.repeat(36)}`;
    const text = `${'x'.repeat(90)} ${secret}`;
    expect(safeText(text, 100)).not.toContain('ghp_');
    expect(safeTail(`${secret} ${'x'.repeat(90)}`, 100)).not.toContain('aaaa');
  });

  it('leaves nothing PostgreSQL refuses', () => {
    const text = safeText('a\u0000b\u001b[31mred\u001b[0m \ud83d tab\tline\nend', 100);
    expect(text).toBe('abred \ufffd tab\tline\nend');
    expect(JSON.stringify(text)).not.toMatch(/\\ud83d|\\u0000/);
  });

  it('cuts between characters, keeping the start of a summary and the end of an output', () => {
    const smiles = '😀'.repeat(10);
    expect([...safeText(smiles, 4)]).toHaveLength(4);
    expect(safeText(smiles, 4).isWellFormed()).toBe(true);
    expect(safeTail(`start ${smiles} end`, 5)).toBe('😀 end');
  });

  it('is null for text that holds nothing', () => {
    expect(safeTextOrNull(' \u0000 ', 10)).toBeNull();
    expect(safeTail('\u0007', 10)).toBeNull();
    expect(safeTail(null, 10)).toBeNull();
  });
});
