import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { buildFeedbackReport, submitFeedback } from '../features/feedback/submitFeedback';
import { showApprovalHistory } from '../features/permissions/approvalHistory';
import { readAccountPreferences } from '../utils/accountPreferences';
import * as api from '../utils/api';

const SECRETS = {} as vscode.SecretStorage;
const IDENTITY = { reportId: 'report-0000000000001', occurredAt: '2026-12-26T09:30:00.000Z' };

function refusal(status: number, error: Record<string, unknown>): Response {
  return new Response(JSON.stringify({ error }), { status });
}

describe('account requests that the server refuses', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(api, 'getAccountToken').mockResolvedValue('account-token');
    vi.spyOn(api, 'getCloudWebOrigin').mockReturnValue('https://agiworkforce.example');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reports feedback refused by a lockdown in the server wording', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      refusal(403, { code: 'FORBIDDEN', message: 'This workspace is locked down.' }),
    );

    await expect(
      submitFeedback(SECRETS, buildFeedbackReport('bug', 'It broke', IDENTITY)),
    ).resolves.toEqual({
      status: 'failed',
      reason: 'This workspace is locked down.',
    });
  });

  it('reports feedback during an outage as a failure, not as a signed-out account', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      refusal(503, { code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable' }),
    );

    await expect(
      submitFeedback(SECRETS, buildFeedbackReport('bug', 'It broke', IDENTITY)),
    ).resolves.toEqual({
      status: 'failed',
      reason: 'Service temporarily unavailable',
      unconfirmed: true,
    });
  });

  it('keeps the status line when the server gave no wording', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 500 }));

    const outcome = await submitFeedback(SECRETS, buildFeedbackReport('bug', 'It broke', IDENTITY));

    expect(outcome).toMatchObject({ status: 'failed' });
    expect(outcome).toMatchObject({ reason: expect.stringContaining('HTTP 500') });
  });

  it('names the policy that blocked the account preferences', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      refusal(403, {
        type: 'organization_policy',
        code: 'surface_sync_disabled',
        message: 'Your workspace turned off sync for this client.',
      }),
    );

    await expect(readAccountPreferences(SECRETS, 'vscode')).rejects.toThrow(
      'Your workspace turned off sync for this client.',
    );
  });

  it('shows an approval history outage in the server wording', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      refusal(503, { code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable' }),
    );

    await showApprovalHistory(SECRETS, { readCli: async () => undefined });

    expect(vscode.window.showErrorMessage).toHaveBeenCalledWith(
      `${PRODUCT_NAMES.code}: approval history could not be loaded, Service temporarily unavailable.`,
    );
  });

  it('lists the decisions the AGI CLI recorded, without needing a sign-in', async () => {
    vi.spyOn(api, 'getAccountToken').mockResolvedValue(undefined);
    vi.mocked(vscode.window.showQuickPick).mockResolvedValue(undefined);

    await showApprovalHistory(SECRETS, {
      readCli: async () => [
        {
          timestamp: '2026-12-10T09:00:00Z',
          decision: 'approved',
          toolName: 'edit_file',
          target: 'src/tasks.js',
        },
        {
          timestamp: '2026-12-10T09:05:00Z',
          decision: 'denied',
          toolName: 'run_command',
          target: 'npm test',
          reason: 'user denied',
        },
      ],
    });

    const items = vi
      .mocked(vscode.window.showQuickPick)
      .mock.calls.at(-1)?.[0] as vscode.QuickPickItem[];
    expect(items.map((item) => item.label)).toEqual(['$(x) run_command', '$(check) edit_file']);
    expect(items[0]?.detail).toBe('npm test (user denied)');
    expect(items[0]?.description).toContain('Denied');
    expect(items.some((item) => item.label.includes('No approvals decided yet'))).toBe(false);
  });
});
