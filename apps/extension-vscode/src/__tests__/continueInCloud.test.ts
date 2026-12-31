import * as vscode from 'vscode';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { modelDisplayNameById, resolveCloudCodeAgentModel } from '@agiworkforce/types';
import {
  continueInCloud,
  describeCloudContinuationReview,
} from '../features/cloud-tasks/continueInCloud';

const source = {
  repository: 'example/workspace',
  repositoryUrl: 'https://github.com/example/workspace',
  branch: 'main',
  upstream: 'origin/main',
  unpushedCommits: 0,
  dirtyPaths: [],
};
const localDefault = 'local-fixture-model';
const chosen = resolveCloudCodeAgentModel(null, 'free');
const cloudLabel = modelDisplayNameById(chosen);

function handoff() {
  const create = vi.fn().mockResolvedValue({ session: { id: 'cloud-session' } });
  const startAgentTurn = vi.fn().mockResolvedValue({ stopReason: 'done' });
  const host = {
    readSource: async () => source,
    resolveApi: async () => ({ create, startAgentTurn }),
    configuredModel: () => ({ route: 'local' as const, model: localDefault }),
    planTier: () => 'free',
  };
  vi.mocked(vscode.window.showInputBox).mockResolvedValueOnce('Inspect the tests');
  return { host, create, startAgentTurn };
}

afterEach(() => vi.clearAllMocks());

describe('Continue in the cloud', () => {
  it('shows both models before creating a session and sends only the approved cloud model', async () => {
    const { host, create, startAgentTurn } = handoff();
    const confirm = vi.mocked(vscode.window.showInformationMessage);
    confirm.mockResolvedValueOnce('Continue in the cloud');
    confirm.mockResolvedValueOnce(undefined);

    await continueInCloud(host);

    expect(confirm).toHaveBeenNthCalledWith(
      1,
      'Continue this work in the cloud on example/workspace?',
      {
        modal: true,
        detail: expect.stringContaining(
          `Model: ${cloudLabel}\nYour default model, ${localDefault}, is for Local sessions only.`,
        ),
      },
      'Continue in the cloud',
    );
    expect(confirm.mock.invocationCallOrder[0]).toBeLessThan(create.mock.invocationCallOrder[0]!);
    expect(startAgentTurn).toHaveBeenCalledWith('cloud-session', {
      goal: 'Inspect the tests',
      model: chosen,
      idempotencyKey: expect.any(String),
    });
  });

  it('creates nothing when the confirmation is cancelled', async () => {
    const { host, create, startAgentTurn } = handoff();
    vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce(undefined);

    await continueInCloud(host);

    expect(create).not.toHaveBeenCalled();
    expect(startAgentTurn).not.toHaveBeenCalled();
  });

  it('shows only the cloud model when the configured default is managed', () => {
    const review = describeCloudContinuationReview(source, { id: chosen });
    expect(review.detail).toContain(`Model: ${cloudLabel}\nNetwork:`);
  });

  it('reuses the request and task ids after a timeout, and says the task may still be running', async () => {
    const first = handoff();
    first.startAgentTurn.mockRejectedValueOnce(
      new Error('The operation was aborted due to timeout'),
    );
    vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce('Continue in the cloud');

    await continueInCloud(first.host);

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining(
        ': stopped waiting. The cloud session may still be working; open it to follow along.',
      ),
      'Open session',
    );
    expect(vscode.window.showErrorMessage).not.toHaveBeenCalled();

    const second = handoff();
    const confirm = vi.mocked(vscode.window.showInformationMessage);
    confirm.mockResolvedValueOnce('Continue in the cloud');
    confirm.mockResolvedValueOnce(undefined);
    await continueInCloud(second.host);

    expect(second.create.mock.calls[0]![0].requestId).toBe(
      first.create.mock.calls[0]![0].requestId,
    );
    expect(second.startAgentTurn.mock.calls[0]![1].idempotencyKey).toBe(
      first.startAgentTurn.mock.calls[0]![1].idempotencyKey,
    );

    const third = handoff();
    confirm.mockResolvedValueOnce('Continue in the cloud');
    confirm.mockResolvedValueOnce(undefined);
    await continueInCloud(third.host);
    expect(third.create.mock.calls[0]![0].requestId).not.toBe(
      first.create.mock.calls[0]![0].requestId,
    );
  });

  it('treats a 409 from the task step as still running, not as another device answering', async () => {
    const { host, startAgentTurn } = handoff();
    startAgentTurn.mockRejectedValueOnce(Object.assign(new Error('conflict'), { status: 409 }));
    vi.mocked(vscode.window.showInformationMessage).mockResolvedValueOnce('Continue in the cloud');

    await continueInCloud({ ...host, readSource: async () => ({ ...source, branch: 'feature' }) });

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining(
        ': stopped waiting. The cloud session may still be working; open it to follow along.',
      ),
      'Open session',
    );
    expect(vscode.window.showErrorMessage).not.toHaveBeenCalledWith(
      expect.stringContaining('another device'),
      expect.anything(),
    );
  });
});
