import { describe, expect, it } from 'vitest';
import { codeFileFor, codeLanguageLabel } from '../codeFileName';

describe('codeFileFor', () => {
  it('names a mermaid block as a .mmd file', () => {
    expect(codeFileFor('mermaid')).toEqual({ fileName: 'code.mmd', extension: 'mmd' });
    expect(codeFileFor(' Mermaid ')).toEqual({ fileName: 'code.mmd', extension: 'mmd' });
  });

  it('keeps the existing names for highlighted, whole-file and unknown languages', () => {
    expect(codeFileFor('ts')).toEqual({ fileName: 'code.ts', extension: 'ts' });
    expect(codeFileFor('dockerfile')).toEqual({ fileName: 'Dockerfile', extension: '' });
    expect(codeFileFor('no-such-language')).toEqual({ fileName: 'code.txt', extension: 'txt' });
  });
});

describe('codeLanguageLabel', () => {
  it('names highlighted languages properly', () => {
    expect(codeLanguageLabel('python')).toBe('Python');
    expect(codeLanguageLabel('javascript')).toBe('JavaScript');
    expect(codeLanguageLabel('csharp')).toBe('C#');
    expect(codeLanguageLabel('proto')).toBe('Protobuf');
    expect(codeLanguageLabel('docker')).toBe('Dockerfile');
  });

  it('resolves aliases the way the highlighter does', () => {
    expect(codeLanguageLabel('py')).toBe('Python');
    expect(codeLanguageLabel('js')).toBe('JavaScript');
    expect(codeLanguageLabel('ts')).toBe('TypeScript');
    expect(codeLanguageLabel('yml')).toBe('YAML');
    expect(codeLanguageLabel('c++')).toBe('C++');
    expect(codeLanguageLabel(' PY ')).toBe('Python');
  });

  it('calls sh and zsh a shell and the rest of the bash family Bash', () => {
    expect(codeLanguageLabel('sh')).toBe('Shell');
    expect(codeLanguageLabel('zsh')).toBe('Shell');
    expect(codeLanguageLabel('bash')).toBe('Bash');
  });

  it('names languages the highlighter does not cover', () => {
    expect(codeLanguageLabel('fsharp')).toBe('F#');
    expect(codeLanguageLabel('vb')).toBe('Visual Basic');
    expect(codeLanguageLabel('mermaid')).toBe('Mermaid');
  });

  it('calls text and an empty token Plain text', () => {
    for (const token of ['text', 'plaintext', 'txt', '', '  ']) {
      expect(codeLanguageLabel(token)).toBe('Plain text');
    }
  });

  it('returns an unknown token as written, trimmed', () => {
    expect(codeLanguageLabel(' shell-session ')).toBe('shell-session');
    expect(codeLanguageLabel('MyLang')).toBe('MyLang');
  });
});
