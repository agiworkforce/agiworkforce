import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { getTokenCounter } from '../data/tokenCounter';
import { recordCompletedTurnUsage } from '../data/turnUsage';
import { fetchBilledCredits } from '../utils/api';
type ScanModule0 = typeof import('../utils/api');

vi.mock('../utils/api', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  fetchBilledCredits: vi.fn(),
  onDidCompleteManagedRequest: () => ({ dispose: () => undefined }),
}));

const SECRETS = {} as vscode.SecretStorage;

describe('the status message after a managed turn', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getTokenCounter().reset();
  });

  it('names the credits a turn cost when bought or given credits paid for it', async () => {
    vi.mocked(fetchBilledCredits).mockResolvedValue(2.5);

    recordCompletedTurnUsage(SECRETS, {
      model: 'm',
      inputTokens: 10,
      outputTokens: 5,
      managedRequestIds: ['agi.vscode.chat.turn-1'],
    });
    await vi.waitFor(() => expect(vscode.window.setStatusBarMessage).toHaveBeenCalled());

    expect(vi.mocked(vscode.window.setStatusBarMessage).mock.calls[0]?.[0]).toContain(
      '2.5 credits',
    );
  });

  it('says nothing of cost for a turn the plan covered', async () => {
    vi.mocked(fetchBilledCredits).mockResolvedValue(0);

    recordCompletedTurnUsage(SECRETS, {
      model: 'm',
      inputTokens: 10,
      outputTokens: 5,
      managedRequestIds: ['agi.vscode.chat.turn-2'],
    });
    await vi.waitFor(() => expect(fetchBilledCredits).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(vscode.window.setStatusBarMessage).not.toHaveBeenCalled();
  });
});

describe('which turns count toward the tokens shown', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getTokenCounter().reset();
  });

  it('leaves out a managed turn that carries no request ids', () => {
    recordCompletedTurnUsage(SECRETS, {
      model: 'm',
      inputTokens: 600_000,
      outputTokens: 100_000,
      trustMode: 'managed',
    });
    expect(getTokenCounter().requestCount).toBe(0);
    expect(fetchBilledCredits).not.toHaveBeenCalled();
  });

  it('counts an own-key or local turn', () => {
    recordCompletedTurnUsage(SECRETS, {
      model: 'm',
      inputTokens: 10,
      outputTokens: 5,
      trustMode: 'byok',
    });
    recordCompletedTurnUsage(SECRETS, {
      model: 'm',
      inputTokens: 10,
      outputTokens: 5,
      trustMode: 'local',
    });
    expect(getTokenCounter().requestCount).toBe(2);
    expect(getTokenCounter().totalTokens).toBe(30);
  });
});
