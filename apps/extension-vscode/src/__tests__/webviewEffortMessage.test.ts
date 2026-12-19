import { describe, expect, it } from 'vitest';
import { DEVELOPER_REASONING_EFFORTS } from '@agiworkforce/local-runtime-contract';
import { parseWebviewMessage } from '../protocol/webviewMessages';

// VSCODE-COMPOSER-EFFORT-DROPPED-01: the composer offers the runtime's whole effort ladder, so the
// host must accept every rung it offers, not only the legacy four.
describe('setEffort message', () => {
  it.each([...DEVELOPER_REASONING_EFFORTS])('accepts the ladder rung %s', (effort) => {
    expect(parseWebviewMessage({ type: 'setEffort', payload: { effort } })).toEqual({
      type: 'setEffort',
      payload: { effort },
    });
  });

  it.each(['xhigh', 'none', 'minimal'])('accepts %s, which the legacy schema dropped', (effort) => {
    expect(parseWebviewMessage({ type: 'setEffort', payload: { effort } })).toBeDefined();
  });

  it.each(['turbo', '', 'MAX', 3])('rejects %j', (effort) => {
    expect(parseWebviewMessage({ type: 'setEffort', payload: { effort } })).toBeUndefined();
  });
});
