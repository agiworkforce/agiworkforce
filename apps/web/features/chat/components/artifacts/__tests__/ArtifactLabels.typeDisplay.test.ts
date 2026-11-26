import { describe, expect, it } from 'vitest';

import { artifactTypeDisplayLabel } from '../ArtifactLabels';

describe('artifactTypeDisplayLabel', () => {
  it('writes word types in sentence case', () => {
    expect(artifactTypeDisplayLabel({ type: 'spreadsheet' } as never)).toBe('Spreadsheet');
    expect(artifactTypeDisplayLabel({ type: 'react' } as never)).toBe('React');
    expect(artifactTypeDisplayLabel({ type: 'document', language: undefined } as never)).toBe(
      'Document',
    );
  });

  it('keeps short format codes as acronyms', () => {
    expect(artifactTypeDisplayLabel({ type: 'csv' } as never)).toBe('CSV');
    expect(artifactTypeDisplayLabel({ type: 'code', language: 'ts' } as never)).toBe('TS');
    expect(artifactTypeDisplayLabel({ type: 'document', language: 'pdf' } as never)).toBe('PDF');
  });

  it('uses the proper names for known languages', () => {
    expect(artifactTypeDisplayLabel({ type: 'code', language: 'typescript' } as never)).toBe(
      'TypeScript',
    );
    expect(artifactTypeDisplayLabel({ type: 'code', language: 'python' } as never)).toBe('Python');
  });
});
