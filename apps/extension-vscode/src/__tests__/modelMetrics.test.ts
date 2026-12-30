import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import { MODEL_PICKER_OPTIONS } from '../features/model-picker/modelConstants';
import { getModelMetrics, ModelMetricsPanel } from '../features/model-picker/modelMetrics';

type Send = (message: { type: string }) => Promise<void> | void;

function openPanel(): { send: Send; webview: { html: string } } {
  let handler: Send | undefined;
  const webview = {
    html: '',
    onDidReceiveMessage: (listener: Send) => {
      handler = listener;
      return { dispose: vi.fn() };
    },
  };
  vi.mocked(vscode.window.createWebviewPanel).mockReturnValueOnce({
    webview,
    onDidDispose: vi.fn(),
    reveal: vi.fn(),
    dispose: vi.fn(),
  } as never);
  const context = new (
    vscode as unknown as { ExtensionContext: new () => vscode.ExtensionContext }
  ).ExtensionContext();
  ModelMetricsPanel.createOrShow(vscode.Uri.file('/mock/extension'), context);
  if (handler === undefined) throw new Error('the dashboard registered no message handler');
  return { send: handler, webview };
}

const openDashboard = (): Send => openPanel().send;

describe('model dashboard reset', () => {
  beforeEach(() => {
    ModelMetricsPanel.currentPanel = undefined;
    getModelMetrics().reset();
    getModelMetrics().recordRequest('family-a', 120);
    vi.mocked(vscode.window.showWarningMessage).mockReset();
  });

  it('keeps the recorded metrics when the reader does not confirm the reset', async () => {
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValue(undefined);
    const send = openDashboard();

    await send({ type: 'reset' });

    expect(vscode.window.showWarningMessage).toHaveBeenCalledWith(
      expect.stringContaining(
        'Reset the model dashboard? Request counts and latency for every model are deleted for good.',
      ),
      expect.objectContaining({ modal: true }),
      'Reset',
    );
    expect(getModelMetrics().getEntries()).toHaveLength(1);
  });

  it('clears the metrics once the reader confirms', async () => {
    vi.mocked(vscode.window.showWarningMessage).mockResolvedValue('Reset' as never);
    const send = openDashboard();

    await send({ type: 'reset' });

    expect(getModelMetrics().getEntries()).toHaveLength(0);
  });
});

describe('model dashboard page', () => {
  const model = MODEL_PICKER_OPTIONS.find((option) => option.id !== 'auto')!;

  beforeEach(() => {
    ModelMetricsPanel.currentPanel = undefined;
    getModelMetrics().reset();
  });

  it.each([0, 1])('carries no inline style its own policy would block (%i models)', (models) => {
    if (models > 0) getModelMetrics().recordRequest(model.id, 9358);

    const { html } = openPanel().webview;

    expect(html).toContain("style-src 'nonce-");
    expect(html).not.toMatch(/\sstyle=/);
  });

  it('names a model and its answer time the way the rest of the product does', () => {
    getModelMetrics().recordRequest(model.id, 9358);

    const { html } = openPanel().webview;

    expect(html).toContain(`<td>${model.label}</td>`);
    expect(html).not.toContain(`<td>${model.id}</td>`);
    expect(html).toContain('<td>9.4 s</td>');
  });
});
