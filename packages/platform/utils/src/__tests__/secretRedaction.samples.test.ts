import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { redactWithPolicy } from '../secretRedaction';

interface Sample {
  readonly name: string;
  readonly text: readonly string[];
  readonly secrets?: readonly (readonly string[])[];
}

const samples = JSON.parse(
  readFileSync(new URL('../__fixtures__/secret-samples.json', import.meta.url), 'utf8'),
) as { removed: Sample[]; kept: Sample[] };

/** The CLI's own redaction is tested with the same samples (apps/cli/src/secret_redaction.rs). */
describe('text a person hands to a model', () => {
  it.each(samples.removed)('loses $name', ({ text, secrets = [] }) => {
    const redacted = redactWithPolicy(text.join(''), 'model');
    for (const secret of secrets) expect(redacted).not.toContain(secret.join(''));
  });

  it.each(samples.kept)('keeps $name', ({ text }) => {
    expect(redactWithPolicy(text.join(''), 'model')).toBe(text.join(''));
  });
});
