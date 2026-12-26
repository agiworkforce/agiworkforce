import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as vscode from 'vscode';
import {
  answerProposedChange,
  discardProposedChange,
  onProposedChangeAnswer,
  openProposedChange,
  registerProposedChangeReview,
  type ProposedChangeAnswer,
} from '../features/permissions/proposedChangeReview';

// The shared vscode mock has no Uri.from; this file supplies one rather than changing the mock.
const UriClass = vscode.Uri as unknown as {
  from?: (c: { scheme: string; path?: string }) => vscode.Uri;
  parse: (value: string) => vscode.Uri;
};
UriClass.from ??= ({ scheme, path = '' }) => UriClass.parse(`${scheme}:${path}`);

function tabInFront(tab: { input: unknown } | undefined): void {
  (vscode.window.tabGroups.activeTabGroup as { activeTab: unknown }).activeTab = tab;
}

function opened(): { uri: vscode.Uri; title: string } {
  const [, , uri, title] = vi
    .mocked(vscode.commands.executeCommand)
    .mock.calls.at(-1) as unknown as [string, vscode.Uri, vscode.Uri, string];
  return { uri, title };
}

describe('Allow and Deny on the comparison of a change that waits for an answer', () => {
  let answers: ProposedChangeAnswer[];
  let subscription: vscode.Disposable;

  beforeEach(() => {
    answers = [];
    subscription = onProposedChangeAnswer((answer) => answers.push(answer));
  });

  afterEach(async () => {
    subscription.dispose();
    tabInFront(undefined);
    await discardProposedChange('request/1');
    await discardProposedChange('request/2');
  });

  it('names the file and what it is, nothing else', async () => {
    await openProposedChange('request/1', '/repo/src/app.ts', 'new');

    expect(opened().title).toBe('app.ts, proposed change');
  });

  it('reports the answer for the request of that tab', async () => {
    await openProposedChange('request/1', '/repo/src/app.ts', 'new');
    const first = opened().uri;
    await openProposedChange('request/2', '/repo/src/app.ts', 'newer');

    expect(answerProposedChange(first, 'once')).toBe(true);
    tabInFront({
      input: new vscode.TabInputTextDiff(vscode.Uri.file('/repo/src/app.ts'), opened().uri),
    });
    expect(answerProposedChange(undefined, 'deny')).toBe(true);

    expect(answers).toEqual([
      { requestId: 'request/1', decision: 'once' },
      { requestId: 'request/2', decision: 'deny' },
    ]);
  });

  it('closes the comparisons a reload left behind, and no others', async () => {
    await openProposedChange('request/1', '/repo/src/app.ts', 'new');
    const app = vscode.Uri.file('/repo/src/app.ts');
    const left = app.with({ scheme: 'agi-proposed', query: 'proposed-request%2F0' });
    const typedIn = app.with({ scheme: 'agi-proposed', query: 'proposed-request%2F00' });
    const tab = (modified: vscode.Uri, isDirty = false) => ({
      input: new vscode.TabInputTextDiff(app, modified),
      isDirty,
    });
    const dead = tab(left);
    const groups = vscode.window.tabGroups as unknown as { all: unknown[] };
    groups.all = [
      { tabs: [tab(opened().uri), dead, tab(typedIn, true), tab(app), { input: undefined }] },
    ];
    vi.mocked(vscode.window.tabGroups.close).mockClear();

    try {
      registerProposedChangeReview().dispose();
      await vi.waitFor(() => expect(vscode.window.tabGroups.close).toHaveBeenCalledOnce());
      expect(vscode.window.tabGroups.close).toHaveBeenCalledWith([dead]);
    } finally {
      groups.all = [];
    }
  });

  it('does nothing for a finished request, another file or no comparison at all', async () => {
    await openProposedChange('request/1', '/repo/src/app.ts', 'new');
    const { uri } = opened();
    await discardProposedChange('request/1');

    expect(answerProposedChange(uri, 'once')).toBe(false);
    expect(answerProposedChange(vscode.Uri.file('/repo/src/app.ts'), 'once')).toBe(false);
    expect(answerProposedChange(undefined, 'once')).toBe(false);
    expect(answers).toEqual([]);
  });
});
