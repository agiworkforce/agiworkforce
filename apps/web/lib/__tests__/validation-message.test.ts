import { describe, expect, it } from 'vitest';
import {
  ManagedCloudProjectCreateRequestSchema,
  PROJECT_NAME_MAX_LENGTH,
} from '@agiworkforce/cloud-contracts';
import { parseProjectRequest } from '@/lib/project-request-validation';

function refusalOf(input: unknown) {
  try {
    parseProjectRequest(ManagedCloudProjectCreateRequestSchema, input);
  } catch (error) {
    return error as Error & { details?: { issues: { path: string; message: string }[] } };
  }
  throw new Error('the request was accepted');
}

describe('a refused project request', () => {
  it('says what to change in words, and keeps the schema wording for clients', () => {
    const error = refusalOf({ name: 'x'.repeat(PROJECT_NAME_MAX_LENGTH + 1) });
    expect(error.message).toBe(
      `The name is too long. Use ${PROJECT_NAME_MAX_LENGTH} characters or fewer.`,
    );
    expect(error.details?.issues[0]?.path).toBe('name');
  });

  it('asks for a missing name', () => {
    expect(refusalOf({ name: '  ' }).message).toBe('Enter the name.');
  });

  it('gives a client the wire name of a field no person filled in', () => {
    expect(refusalOf({ name: 'Plan', accentColor: 'mauve' }).message).toMatch(/^accentColor: /);
  });
});
