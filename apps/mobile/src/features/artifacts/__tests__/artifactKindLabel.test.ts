import { artifactKindLabel } from '../kindLabel';

describe('artifactKindLabel', () => {
  it('names a code artifact by its language as written', () => {
    expect(artifactKindLabel({ kind: 'code', language: 'typescript' })).toBe('typescript');
  });

  it('names any other artifact by its kind as a word, not its lowercase id', () => {
    expect(artifactKindLabel({ kind: 'document' })).toBe('Document');
    expect(artifactKindLabel({ kind: 'research' })).toBe('Research');
  });
});
