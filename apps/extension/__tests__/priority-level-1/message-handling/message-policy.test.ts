import { describe, expect, test } from 'vitest';
import {
  DISCOVERY_MESSAGE_TYPES,
  MESSAGE_POLICY,
  getMessagePolicy,
} from '../../../src/background/policy';

describe('L1 Message Handling - Policy resolution', () => {
  test('HAPPY_PATH: every declared policy resolves with valid fields', () => {
    for (const [type, policy] of Object.entries(MESSAGE_POLICY)) {
      const resolved = getMessagePolicy(type);
      expect(resolved).toEqual(policy);
      expect(['extension-page-only', 'allowlisted-tab', 'discovery']).toContain(
        resolved.senderClass,
      );
      expect(typeof resolved.allowsCrossTab).toBe('boolean');
    }
  });

  test('SECURITY: a message type with no policy entry is reachable from extension pages only', () => {
    const policy = getMessagePolicy('GET_PAGE_INFO');
    expect(policy.senderClass).toBe('extension-page-only');
    expect(policy.allowsCrossTab).toBe(true);
  });

  test('SECURITY: discovery class holds only GET_PAGE_ACCESS (no other message bypasses the allowlist)', () => {
    expect([...DISCOVERY_MESSAGE_TYPES]).toEqual(['GET_PAGE_ACCESS']);
  });
});
