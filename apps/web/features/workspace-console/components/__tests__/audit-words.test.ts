import { describe, expect, it } from 'vitest';
import { auditWords } from '../../audit-words';

describe('auditWords', () => {
  it.each([
    ['data_accessed', 'Data accessed'],
    ['organization_retention_policy', 'Organization retention policy'],
    ['scim_user_provisioned', 'SCIM user provisioned'],
    ['web', 'Web'],
    ['', ''],
  ])('%s reads as "%s"', (code, words) => {
    expect(auditWords(code)).toBe(words);
  });
});
