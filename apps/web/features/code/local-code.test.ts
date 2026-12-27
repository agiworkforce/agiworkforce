import { describe, expect, it } from 'vitest';
import { modelsCatalog } from '@agiworkforce/types';
import {
  DEVELOPER_APPROVAL_ASK_REASONS,
  messageTextInputs,
  type DeveloperRuntimeModels,
  type DeveloperSessionGroup,
  type LocalDeveloperSession,
} from '@agiworkforce/local-runtime-contract';

/** A real catalog entry, read at run time so no concrete id is pinned here. */
const catalogModelId = Object.keys(modelsCatalog.models)[0] as string;
const catalogModelName = modelsCatalog.models[catalogModelId]?.name as string;
const OTHER_MODEL = 'qa-provider/qa-other';
const LOCAL_MODEL = 'qa-runner/qa-local';
const CONFIGURED_MODEL = 'qa-provider/qa-default';
import {
  EMPTY_LOCAL_TURN,
  LOCAL_CODE_COPY,
  detectTestCommand,
  localApprovalDecisions,
  localApprovalFacts,
  localFileChangeLabel,
  localSessionMarker,
  localTurnChanges,
  nextSessionMarker,
  nextCycledAgentMode,
  rememberableAgentMode,
  localModelChoices,
  localFailureAction,
  localFolderChoice,
  localFolderChoices,
  localModelLabel,
  localModelSetup,
  localProviderSetups,
  localOfferFor,
  localTurnFailureSentence,
  startingModelId,
  localSessionContext,
  localSessionOriginLabel,
  localTranscriptItems,
  localTurnIsRunning,
  localTurnStopReason,
  newSessionLabel,
  preferredLocalRootId,
  resolveLocalRoute,
  sharedUnavailableLine,
  localReviewComment,
  localReviewCommentsMessage,
  localReviewLines,
  localPreviewErrorsMessage,
  localReviewTotals,
  LOCAL_FILES_SHORTCUT,
  LOCAL_REVIEW_SHORTCUT,
  LOCAL_TERMINAL_SHORTCUT,
  isLocalFilesShortcut,
  isLocalReviewShortcut,
  isLocalTerminalShortcut,
  localFolderName,
  localShortcutBadge,
  localTerminalTabLabel,
} from './local-code';

const session: LocalDeveloperSession = {
  id: 'thread-1',
  rootId: 'root-1',
  title: 'Quote the readme',
  cwd: '/work/qa-project',
  model: OTHER_MODEL,
  provider: 'a-provider',
  trustMode: 'byok',
  status: 'idle',
  createdAt: '2026-09-14T11:00:00Z',
  updatedAt: '2026-09-14T11:05:00Z',
  origin: 'vscode',
};

function group(overrides: Partial<DeveloperSessionGroup> = {}): DeveloperSessionGroup {
  return {
    rootId: 'root-1',
    name: 'qa-project',
    path: '/work/qa-project',
    branch: 'main',
    sessions: [session],
    ...overrides,
  };
}

const runtime: DeveloperRuntimeModels = {
  models: [
    { id: LOCAL_MODEL, provider: 'qa-runner', local: true },
    { id: OTHER_MODEL, provider: 'qa-provider', local: true },
  ],
  hostModels: [],
  defaultModelId: CONFIGURED_MODEL,
  defaultAgentMode: null,
  defaultReasoningEffort: null,
  managedSignedIn: false,
};

const hostRuntime: DeveloperRuntimeModels = {
  ...runtime,
  hostModels: [
    {
      id: LOCAL_MODEL,
      provider: 'qa-runner',
      reachable: true,
      trustMode: 'local',
      unreachable: null,
    },
    {
      id: OTHER_MODEL,
      provider: 'qa-provider',
      reachable: false,
      trustMode: 'byok',
      unreachable: {
        code: 'provider_auth_missing',
        action: 'sign_in_provider',
        provider: 'qa-provider',
      },
    },
  ],
};

describe('local code surface', () => {
  it('offers only what the host can reach, whatever the folder has used', () => {
    const choices = localModelChoices(hostRuntime, [{ ...session, model: catalogModelId }]);

    expect(choices.map((choice) => [choice.id, choice.evidence])).toEqual([
      [LOCAL_MODEL, 'reachable'],
      [CONFIGURED_MODEL, 'configured'],
    ]);
  });

  it('names a route once, however many of its models cannot run', () => {
    const setups = localProviderSetups(hostRuntime);

    expect(setups).toHaveLength(1);
    expect(setups[0]?.provider).toBe('qa-provider');
    expect(setups[0]?.count).toBe(1);
    expect(setups[0]?.offer).toEqual({ kind: 'copy', text: 'agi login qa-provider' });
  });

  it('says which route a model is waiting on, and nothing for one that runs', () => {
    expect(localModelSetup(hostRuntime, OTHER_MODEL)?.provider).toBe('qa-provider');
    expect(localModelSetup(hostRuntime, LOCAL_MODEL)).toBeNull();
    expect(localModelSetup(null, OTHER_MODEL)).toBeNull();
  });

  it('starts a session on a model the host can reach, never one it cannot', () => {
    expect(startingModelId(hostRuntime, [{ ...session, model: OTHER_MODEL }])).toBe(LOCAL_MODEL);
  });

  it('offers what the folder has used, then what is installed, then the default', () => {
    const choices = localModelChoices(runtime, [
      { ...session, model: catalogModelId },
      { ...session, id: 'b', model: catalogModelId },
    ]);

    expect(choices.map((choice) => [choice.id, choice.evidence])).toEqual([
      [catalogModelId, 'used-here'],
      [LOCAL_MODEL, 'installed'],
      [OTHER_MODEL, 'installed'],
      [CONFIGURED_MODEL, 'configured'],
    ]);
    expect(choices[0]?.label).toBe(catalogModelName);
  });

  it('starts a session on the best-evidenced model rather than the configured default', () => {
    expect(startingModelId(runtime, [{ ...session, model: catalogModelId }])).toBe(catalogModelId);
    expect(startingModelId(runtime, [])).toBe(LOCAL_MODEL);
    expect(startingModelId({ ...runtime, models: [] }, [])).toBe(CONFIGURED_MODEL);
    expect(startingModelId(null, [])).toBeUndefined();
  });

  it('names a model once, however many sessions used it', () => {
    const choices = localModelChoices(
      {
        models: [{ id: OTHER_MODEL, provider: 'qa-provider', local: false }],
        hostModels: [],
        defaultModelId: OTHER_MODEL,
        defaultAgentMode: null,
        defaultReasoningEffort: null,
        managedSignedIn: true,
      },
      [{ ...session, model: OTHER_MODEL }],
    );

    expect(choices).toHaveLength(1);
    expect(choices[0]?.evidence).toBe('used-here');
  });

  it('names the surface that opened a session', () => {
    expect(localSessionOriginLabel(session)).toBe('VS Code');
    expect(localSessionOriginLabel({ ...session, origin: 'cli' })).toBe('CLI');
    expect(localSessionOriginLabel({ ...session, origin: 'desktop' })).toBe('Desktop');
  });

  it('names a model the way the catalog does', () => {
    expect(localModelLabel(catalogModelId)).toBe(catalogModelName);
    expect(localModelLabel(null)).toBeNull();
  });

  it('keeps the id of a model the catalog does not carry', () => {
    expect(localModelLabel(LOCAL_MODEL)).toBe(LOCAL_MODEL);
  });

  it('reads the folder, branch, model and trust into one line', () => {
    expect(localSessionContext({ ...session, model: catalogModelId }, group())).toBe(
      `qa-project, main, ${catalogModelName}, Your key`,
    );
  });

  it('drops a branch a folder does not have rather than printing its absence', () => {
    expect(
      localSessionContext({ ...session, model: catalogModelId }, group({ branch: null })),
    ).toBe(`qa-project, ${catalogModelName}, Your key`);
  });

  it('says a missing key in the desktop\u2019s own words, naming the terminal command', () => {
    expect(
      localTurnFailureSentence({
        code: 'provider_auth_missing',
        message: '[anthropic] Authentication failed: No API key found. Run `agi login anthropic`.',
        provider: 'anthropic',
        action: 'sign_in_provider',
        retryable: false,
      }),
    ).toBe(
      'No Anthropic key on this computer. Run `agi login anthropic` in a terminal, then start a new chat.',
    );
  });

  it('preserves a managed access refusal without asking the user to sign out', () => {
    const failure = {
      code: 'invalid_request' as const,
      message: 'Managed coding requires a plan upgrade.',
      provider: 'managed_cloud',
      action: 'open_settings' as const,
      retryable: false,
    };
    expect(localTurnFailureSentence(failure)).toBe(failure.message);
    expect(localOfferFor(failure.action, failure.provider, failure.retryable)).toBeNull();
  });

  it('sends an ended account session back to the app sign-in, never to a terminal', () => {
    const failure = {
      code: 'provider_auth_missing' as const,
      message: '[managed_cloud] Authentication failed. Run `agi login managed_cloud`.',
      provider: 'managed_cloud',
      action: 'sign_in_provider' as const,
      retryable: false,
    };

    const sentence = localTurnFailureSentence(failure);

    expect(sentence).toContain('Sign out of AGI and sign back in');
    expect(sentence).not.toContain('agi login');
    expect(localOfferFor(failure.action, failure.provider, failure.retryable)).toBeNull();
    expect(
      localTurnFailureSentence({ ...failure, code: 'account_signed_out', provider: null }),
    ).toBe(sentence);
  });

  it('says the plan does not include the model', () => {
    expect(
      localTurnFailureSentence({
        code: 'plan_excludes_model',
        message: 'Upgrade to use this model.',
        provider: null,
        action: 'upgrade_plan',
        retryable: false,
      }),
    ).toContain('Your plan does not include this model');
  });

  it('says a spent free allowance is shared by the plan, not a limit on this account', () => {
    const sentence = localTurnFailureSentence({
      code: 'free_allowance_exhausted',
      message: '[open_router] Rate limit exceeded: free-models-per-day',
      provider: 'open_router',
      action: 'none',
      retryable: false,
    });

    expect(sentence).toBe(
      "The free model has used up the allowance everyone on the Free plan shares, so this is not a limit on this account. It reopens on the provider's own schedule, so send it again later.",
    );
    // A Free account has no other model to move to, so an offer to choose one
    // is an instruction the reader cannot follow.
    expect(sentence).not.toMatch(/auto|another model|choose a model/iu);
    expect(sentence).not.toContain('free-models-per-day');
  });

  it('separates the reader’s own usage limit from a limit their plan shares', () => {
    const own = localTurnFailureSentence({
      code: 'usage_limit_reached',
      message: 'Quota exceeded.',
      provider: null,
      action: 'none',
      retryable: false,
    });

    expect(own).toBe(
      'This account has reached a usage limit its plan sets. Open Usage to see when it resets, then send it again.',
    );
    expect(own).not.toBe(
      localTurnFailureSentence({
        code: 'free_allowance_exhausted',
        message: 'Quota exceeded.',
        provider: null,
        action: 'none',
        retryable: false,
      }),
    );
  });

  it('says a response stopped part way through rather than that nothing answered', () => {
    const interrupted = localTurnFailureSentence({
      code: 'stream_interrupted',
      message: '[deepseek] Stream error: connection reset',
      provider: 'deepseek',
      action: 'retry',
      retryable: true,
    });

    expect(interrupted).toBe(
      'DeepSeek stopped part way through the response. Send it again to get the rest.',
    );
    expect(interrupted).not.toMatch(/could not be reached/iu);
    // A failure the CLI reported without naming a route still gets a sentence.
    expect(
      localTurnFailureSentence({
        code: 'stream_interrupted',
        message: '[deepseek] Stream error: connection reset',
        provider: null,
        action: 'retry',
        retryable: true,
      }),
    ).toBe('The response stopped part way through. Send it again to get the rest.');
  });

  it('names a truncated answer and a refusal as themselves, never as the CLI line', () => {
    const cliLine = 'x';
    expect(
      localTurnFailureSentence({
        code: 'output_limit_reached',
        message: cliLine,
        provider: 'deepseek',
        action: 'none',
        retryable: false,
      }),
    ).toBe(
      "The answer reached this model's maximum length and stopped there. Ask for a shorter answer, or split the request.",
    );
    expect(
      localTurnFailureSentence({
        code: 'refused_by_safety',
        message: cliLine,
        provider: 'deepseek',
        action: 'none',
        retryable: false,
      }),
    ).toBe("The provider's safety system declined this request.");
  });

  it('keeps the CLI line for a failure it has nothing better to say about', () => {
    expect(
      localTurnFailureSentence({
        code: 'unknown',
        message: 'The model refused the request.',
        provider: 'deepseek',
        action: 'none',
        retryable: false,
      }),
    ).toBe('The model refused the request.');
  });

  it('offers the command to copy rather than a sign-in button it cannot honour', () => {
    expect(
      localFailureAction({
        code: 'provider_auth_missing',
        message: 'x',
        provider: 'anthropic',
        action: 'sign_in_provider',
        retryable: false,
      }),
    ).toEqual({ kind: 'copy', text: 'agi login anthropic' });
  });

  it('offers a resend only when the CLI says the turn is retryable', () => {
    const base = { code: 'provider_rate_limited', message: 'x', provider: 'qa-provider' } as const;

    expect(localFailureAction({ ...base, action: 'retry', retryable: true })).toEqual({
      kind: 'retry',
    });
    expect(localFailureAction({ ...base, action: 'retry', retryable: false })).toBeNull();
    expect(localFailureAction({ ...base, action: 'none', retryable: true })).toBeNull();
  });

  it('names the folder in the new-session action', () => {
    expect(newSessionLabel('qa-project')).toBe('New chat in qa-project');
  });

  it('shows a stored transcript with no stop reason on any reply', () => {
    const items = localTranscriptItems(
      [
        { role: 'user', text: 'Read the readme' },
        { role: 'assistant', text: '# QA project' },
        { role: 'user', text: '' },
      ],
      EMPTY_LOCAL_TURN,
    );

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ kind: 'task', text: 'Read the readme' });
    expect(items[1]).toMatchObject({ kind: 'reply', text: '# QA project', stopReason: null });
  });

  it('puts the turn in flight after the stored transcript, with its tool rows', () => {
    const items = localTranscriptItems([{ role: 'user', text: 'earlier' }], {
      turnId: 'turn-1',
      prompt: 'Reply with exactly: desktop leg ok',
      steered: [],
      reply: 'desktop leg ok',
      tools: [
        {
          toolCallId: 'call-1',
          name: 'read_file',
          summary: 'Read README.md',
          output: '# QA',
          isError: false,
          state: 'finished',
          command: null,
          files: [],
        },
      ],
      diff: null,
      outcome: null,
      failure: null,
    });

    expect(items.map((item) => item.kind)).toEqual(['task', 'task', 'steps', 'reply']);
    expect(items[2]).toMatchObject({
      kind: 'steps',
      steps: [{ index: 0, toolName: 'read_file', label: 'Read README.md' }],
    });
    expect(items[3]).toMatchObject({ stopReason: null });
  });

  it('leaves out a call that has not started, and reads a command as its command line', () => {
    const items = localTranscriptItems([], {
      ...EMPTY_LOCAL_TURN,
      turnId: 'turn-1',
      prompt: 'build it',
      tools: [
        {
          toolCallId: 'call-1',
          name: 'run_command',
          summary: 'pnpm build',
          output: 'built',
          isError: false,
          state: 'running',
          command: 'pnpm build --filter web',
          files: [{ path: 'dist/index.js', change: 'created' }],
        },
        {
          toolCallId: 'call-2',
          name: 'write_file',
          summary: 'write_file',
          output: '',
          isError: false,
          state: 'queued',
          command: null,
          files: [],
        },
      ],
      diff: { unifiedDiff: '--- a/x\n+++ b/x\n+one', paths: ['x'] },
    });

    const steps = items.find((item) => item.kind === 'steps');
    expect(steps).toBeDefined();
    if (steps?.kind !== 'steps') throw new Error('expected the live steps block');
    expect(steps.steps[0]).toMatchObject({
      label: 'pnpm build --filter web',
      output: 'built\nCreated dist/index.js',
    });
    expect(steps.steps).toHaveLength(1);
    expect(steps.runningStep).toBe(0);
  });

  it('gives a stored turn the steps, times and changes it had while the page was open', () => {
    const kept = {
      turnId: 'turn-1',
      reply: 'Done.',
      startedAt: '2026-12-24T10:00:00.000Z',
      endedAt: '2026-12-24T10:02:14.000Z',
      tools: [
        {
          toolCallId: 'call-1',
          name: 'edit_file',
          summary: '/work/qa-project/src/a.ts',
          output: '',
          isError: false,
          state: 'finished' as const,
          command: null,
          files: [{ path: '/work/qa-project/src/a.ts', change: 'modified' as const }],
        },
      ],
      diff: {
        unifiedDiff:
          '--- a//work/qa-project/src/a.ts\n+++ b//work/qa-project/src/a.ts\n-old\n+new\n+more',
        paths: ['/work/qa-project/src/a.ts'],
      },
    };
    const change = { path: 'src/a.ts', kind: 'edited', added: 2, removed: 1 };
    const record = { workspace: '/work/qa-project', finished: [kept] };
    for (const messages of [
      [
        { role: 'user', text: 'fix it', turnId: 'turn-1' },
        { role: 'assistant', text: 'Done.', turnId: 'turn-1' },
      ],
      [
        { role: 'user', text: 'fix it' },
        { role: 'assistant', text: 'Done.' },
      ],
    ]) {
      const items = localTranscriptItems(messages, EMPTY_LOCAL_TURN, undefined, record);
      expect(items.map((item) => item.kind)).toEqual(['task', 'steps', 'reply']);
      expect(items[1]).toMatchObject({
        startedAt: kept.startedAt,
        endedAt: kept.endedAt,
        steps: [{ change }],
        files: [change],
      });
    }
    const other = [{ role: 'assistant', text: 'Something else.' }];
    expect(localTranscriptItems(other, EMPTY_LOCAL_TURN, undefined, record)).toHaveLength(1);
  });

  it('says a stopped turn was stopped even when it had said nothing', () => {
    const items = localTranscriptItems([], {
      ...EMPTY_LOCAL_TURN,
      turnId: 'turn-1',
      prompt: 'build it',
      outcome: 'interrupted',
      tools: [
        {
          toolCallId: 'call-1',
          name: 'run_command',
          summary: 'pnpm build',
          output: '',
          isError: false,
          state: 'finished',
          command: 'pnpm build',
          files: [],
        },
      ],
    });
    expect(items.at(-1)).toMatchObject({ kind: 'reply', text: '', stopReason: 'cancelled' });
  });

  it('renders a failed turn as the sentence, not the CLI line', () => {
    const items = localTranscriptItems([], {
      ...EMPTY_LOCAL_TURN,
      turnId: 'turn-1',
      prompt: 'ping',
      outcome: 'failed',
      failure: {
        code: 'provider_auth_missing',
        message: '[anthropic] Authentication failed: No API key found.',
        provider: 'anthropic',
        action: 'sign_in_provider',
        retryable: false,
      },
    });

    expect(items.at(-1)).toMatchObject({
      kind: 'reply',
      text: 'No Anthropic key on this computer. Run `agi login anthropic` in a terminal, then start a new chat.',
      stopReason: 'error',
    });
  });

  it('reads a finished turn into the stop reason the transcript renders', () => {
    expect(localTurnStopReason({ ...EMPTY_LOCAL_TURN, outcome: 'completed' })).toBe('done');
    expect(localTurnStopReason({ ...EMPTY_LOCAL_TURN, outcome: 'failed' })).toBe('error');
    expect(localTurnStopReason({ ...EMPTY_LOCAL_TURN, outcome: 'interrupted' })).toBe('cancelled');
    expect(localTurnStopReason(EMPTY_LOCAL_TURN)).toBeNull();
  });

  it('calls a turn running only while it has an id and no outcome', () => {
    expect(localTurnIsRunning(EMPTY_LOCAL_TURN)).toBe(false);
    expect(localTurnIsRunning({ ...EMPTY_LOCAL_TURN, turnId: 'turn-1' })).toBe(true);
    expect(
      localTurnIsRunning({ ...EMPTY_LOCAL_TURN, turnId: 'turn-1', outcome: 'completed' }),
    ).toBe(false);
  });

  it('shows one line only when every folder reports the same missing runtime', () => {
    const missing = { message: 'The AGI CLI is not on this app’s PATH.', hint: 'Install it.' };

    expect(
      sharedUnavailableLine([
        group({ rootId: 'a', sessions: [], unavailable: missing }),
        group({ rootId: 'b', sessions: [], unavailable: missing }),
      ]),
    ).toBe('The AGI CLI is not on this app’s PATH. Install it.');

    expect(
      sharedUnavailableLine([
        group({ rootId: 'a', sessions: [], unavailable: missing }),
        group({ rootId: 'b' }),
      ]),
    ).toBeNull();

    expect(sharedUnavailableLine([group()])).toBeNull();
  });
});

describe('resolving a linked local session', () => {
  const wanted = { rootId: 'root-1', threadId: 'thread-1' };
  const target = session;

  it('opens the session when the folder lists it, even after a later failed read', () => {
    const listed = group({ rootId: 'root-1', sessions: [target] });

    expect(resolveLocalRoute([listed], wanted, null)).toEqual({ kind: 'found', session: target });
    expect(resolveLocalRoute([listed], wanted, 'closed')).toEqual({
      kind: 'found',
      session: target,
    });
  });

  it('waits, and says why, when the folder could not be read', () => {
    const resolution = resolveLocalRoute(
      [
        group({
          rootId: 'root-1',
          sessions: [],
          unavailable: { message: 'Timed out.', hint: 'Try again.' },
        }),
      ],
      wanted,
      null,
    );

    expect(resolution).toEqual({ kind: 'waiting', notice: 'Timed out. Try again.' });
  });

  it('waits when the folder withholds its sessions until commands are allowed', () => {
    const resolution = resolveLocalRoute(
      [group({ rootId: 'root-1', sessions: [], sessionsWithheld: true })],
      wanted,
      null,
    );

    expect(resolution).toEqual({ kind: 'waiting', notice: LOCAL_CODE_COPY.sessionWithheld });
  });

  it('waits when the whole list failed, whatever the stale groups say', () => {
    expect(resolveLocalRoute([], wanted, 'closed')).toEqual({
      kind: 'waiting',
      notice: LOCAL_CODE_COPY.sessionUnreadable,
    });
  });

  it('calls the session missing only from a complete list', () => {
    expect(resolveLocalRoute([group({ rootId: 'root-1', sessions: [] })], wanted, null)).toEqual({
      kind: 'missing',
    });
    expect(resolveLocalRoute([], wanted, null)).toEqual({ kind: 'missing' });
  });
});

describe('the folder a new local session starts in', () => {
  const touched = (id: string, at: string): LocalDeveloperSession => ({
    ...session,
    id,
    updatedAt: at,
  });

  it('prefers the folder whose sessions were touched last', () => {
    expect(
      preferredLocalRootId([
        group({ rootId: 'older', sessions: [touched('a', '2026-09-10T09:00:00Z')] }),
        group({ rootId: 'newer', sessions: [touched('b', '2026-09-14T09:00:00Z')] }),
      ]),
    ).toBe('newer');
  });

  it('falls back to an approved folder that has never been used', () => {
    expect(preferredLocalRootId([group({ rootId: 'fresh', sessions: [] })])).toBe('fresh');
  });

  it('never proposes a folder whose runtime cannot start one', () => {
    const missing = { message: 'No CLI.', hint: 'Install it.' };
    expect(
      preferredLocalRootId([group({ rootId: 'blocked', sessions: [], unavailable: missing })]),
    ).toBeNull();
    expect(preferredLocalRootId([])).toBeNull();
  });
});

describe('localFolderChoices', () => {
  it('carries the folder name, its branch and why it cannot run', () => {
    const missing = { message: 'No CLI.', hint: 'Install it.' };
    expect(
      localFolderChoices([
        group({ rootId: 'ok' }),
        group({ rootId: 'blocked', branch: null, unavailable: missing }),
      ]),
    ).toEqual([
      { rootId: 'ok', name: 'qa-project', branch: 'main', unavailable: null },
      { rootId: 'blocked', name: 'qa-project', branch: null, unavailable: 'No CLI. Install it.' },
    ]);
  });

  it('finds one folder by its root, and nothing without a root', () => {
    expect(localFolderChoice([group({ rootId: 'ok' })], 'ok')?.name).toBe('qa-project');
    expect(localFolderChoice([group({ rootId: 'ok' })], null)).toBeNull();
    expect(localFolderChoice([group({ rootId: 'ok' })], 'other')).toBeNull();
  });
});

describe('the model a new local session starts on', () => {
  const at = (id: string, model: string, updatedAt: string): LocalDeveloperSession => ({
    ...session,
    id,
    model,
    updatedAt,
  });
  const host = (id: string) => ({
    id,
    provider: 'qa-provider',
    reachable: true,
    trustMode: 'byok' as const,
    unreachable: null,
  });
  const total = ([, value]: [string, { inputCost: number; outputCost: number }]) =>
    value.inputCost + value.outputCost;
  const priceOf = (id: string): [string, { inputCost: number; outputCost: number }] => {
    const entry = modelsCatalog.models[id];
    if (!entry) throw new Error(`no catalog entry for ${id}`);
    return [id, entry];
  };
  const byTier = (tier: string) =>
    Object.entries(modelsCatalog.models).filter(([, value]) => value.qualityTier === tier);
  const topTierId = byTier('best').sort((a, b) => total(b) - total(a))[0]?.[0] as string;
  const cheapId = byTier('fast')
    .filter(([, value]) => value.inputCost > 0)
    .sort((a, b) => total(a) - total(b))[0]?.[0] as string;

  it('reads a real top tier route and a real cheap one out of the catalog', () => {
    expect(topTierId).toBeTruthy();
    expect(cheapId).toBeTruthy();
    expect(total(priceOf(cheapId))).toBeLessThan(total(priceOf(topTierId)));
  });

  it('takes the folder`s last used model when the host can still reach it', () => {
    const runtimeWithBoth: DeveloperRuntimeModels = {
      models: [],
      hostModels: [host(topTierId), host(cheapId)],
      defaultModelId: topTierId,
      defaultAgentMode: null,
      defaultReasoningEffort: null,
      managedSignedIn: false,
    };

    expect(
      startingModelId(runtimeWithBoth, [
        at('a', topTierId, '2026-09-10T09:00:00Z'),
        at('b', cheapId, '2026-09-14T09:00:00Z'),
      ]),
    ).toBe(cheapId);
  });

  it('never makes a top tier route the silent default of a fresh folder', () => {
    const runtimeTopDefault: DeveloperRuntimeModels = {
      models: [],
      hostModels: [host(topTierId), host(cheapId)],
      defaultModelId: topTierId,
      defaultAgentMode: null,
      defaultReasoningEffort: null,
      managedSignedIn: false,
    };

    expect(startingModelId(runtimeTopDefault, [])).toBe(cheapId);
  });

  it('takes the host default over the cheapest when it is not top tier', () => {
    const runtimeCheapDefault: DeveloperRuntimeModels = {
      models: [],
      hostModels: [host(topTierId), host(cheapId)],
      defaultModelId: cheapId,
      defaultAgentMode: null,
      defaultReasoningEffort: null,
      managedSignedIn: false,
    };

    expect(startingModelId(runtimeCheapDefault, [])).toBe(cheapId);
  });

  it('offers nothing when the host can reach nothing', () => {
    expect(
      startingModelId(
        {
          models: [],
          hostModels: [],
          defaultModelId: null,
          defaultAgentMode: null,
          defaultReasoningEffort: null,
          managedSignedIn: false,
        },
        [],
      ),
    ).toBeUndefined();
  });
});

describe('the test command a folder declares', () => {
  const scripts = (test: string) => JSON.stringify({ scripts: { test } });

  it('runs the package test script with the package manager the lockfile names', () => {
    expect(detectTestCommand(['package.json', 'pnpm-lock.yaml'], scripts('vitest'))).toBe(
      'pnpm test',
    );
    expect(detectTestCommand(['package.json', 'yarn.lock'], scripts('jest'))).toBe('yarn test');
    expect(detectTestCommand(['package.json', 'bun.lock'], scripts('bun test'))).toBe(
      'bun run test',
    );
    expect(detectTestCommand(['package.json'], scripts('node --test'))).toBe('npm test');
  });

  it('ignores the placeholder npm writes and a manifest it cannot read', () => {
    const placeholder = scripts('echo "Error: no test specified" && exit 1');
    expect(detectTestCommand(['package.json'], placeholder)).toBeNull();
    expect(detectTestCommand(['package.json', 'Cargo.toml'], '{not json')).toBe('cargo test');
  });

  it('falls back to the language toolchain the folder declares', () => {
    expect(detectTestCommand(['Cargo.toml'], null)).toBe('cargo test');
    expect(detectTestCommand(['go.mod'], null)).toBe('go test ./...');
    expect(detectTestCommand(['pyproject.toml'], null)).toBe('pytest');
    expect(detectTestCommand(['README.md'], null)).toBeNull();
  });
});

describe('local approvals', () => {
  const approval = {
    turnId: 'turn-1',
    requestId: 'ask-1',
    kind: 'Exec',
    summary: 'Run tests',
    detail: '',
    command: 'cargo test -p agiworkforce-cli',
    riskLevel: 'medium' as const,
    reversible: false,
    proposedCommandPrefix: ['cargo', 'test'],
  };

  it('offers a command rule only when the CLI proposed one', () => {
    const { proposedCommandPrefix: _none, ...unproposed } = approval;
    expect(localApprovalDecisions(unproposed)).toEqual([
      'approve_once',
      'approve_for_session',
      'deny',
      'deny_and_stop',
    ]);
    expect(localApprovalDecisions({ ...approval, proposedCommandPrefix: [] })).not.toContain(
      'always_allow_command',
    );
  });

  it('lists every decision for a proposed rule, and no rule for anything else', () => {
    expect(localApprovalDecisions(approval)).toEqual([
      'approve_once',
      'approve_for_session',
      'always_allow_command',
      'deny',
      'deny_and_stop',
    ]);
    const { proposedCommandPrefix: _rule, ...fileWrite } = approval;
    expect(localApprovalDecisions({ ...fileWrite, kind: 'FileWrite', command: null })).toEqual([
      'approve_once',
      'approve_for_session',
      'deny',
      'deny_and_stop',
    ]);
  });
});

describe('why an approval is on screen', () => {
  const approval = {
    turnId: 'turn-1',
    requestId: 'ask-1',
    kind: 'FileEdit',
    summary: 'Allow this edit?',
    detail: 'src/a.ts',
    command: null,
    riskLevel: 'medium' as const,
    reversible: null,
  };

  it('has words for every reason the CLI can give but the permission a person chose', () => {
    for (const askReason of DEVELOPER_APPROVAL_ASK_REASONS) {
      if (askReason === 'permission_mode') continue;
      const [reason] = localApprovalFacts(
        { ...approval, askReason, agentMode: 'ask' },
        '/work/orders-api',
      );
      expect(reason, askReason).toMatch(/^(Asks because|The agent asked)/);
    }
  });

  it('does not explain a question by the permission the person chose', () => {
    expect(
      localApprovalFacts(
        { ...approval, askReason: 'permission_mode', agentMode: 'ask' },
        '/work/orders-api',
      ),
    ).toEqual(['The chat works in orders-api.']);
  });

  it('does not say a change stays in the folder, only where the session works', () => {
    expect(localApprovalFacts(approval, 'C:\\work\\orders-api\\')).toEqual([
      'The chat works in orders-api.',
    ]);
  });

  it('leaves out a session grant the CLI would not keep', () => {
    expect(localApprovalDecisions({ ...approval, sessionAllowSaved: false })).toEqual([
      'approve_once',
      'deny',
      'deny_and_stop',
    ]);
  });
});

describe('local steering', () => {
  it('shows what was added to a running turn after the work so far', () => {
    const items = localTranscriptItems([], {
      ...EMPTY_LOCAL_TURN,
      turnId: 'turn-1',
      prompt: 'fix it',
      steered: ['use the other file', ''],
    });

    expect(items.map((item) => (item.kind === 'task' ? item.text : item.kind))).toEqual([
      'fix it',
      'use the other file',
    ]);
  });
});

describe('local turn options', () => {
  it('remembers every posture but bypass', () => {
    expect(rememberableAgentMode('plan')).toBe('plan');
    expect(rememberableAgentMode('auto')).toBe('auto');
    expect(rememberableAgentMode('bypass')).toBeNull();
    expect(rememberableAgentMode('yolo')).toBeNull();
    expect(rememberableAgentMode(null)).toBeNull();
  });

  it('cycles Ask, Auto and Plan and never steps into bypass', () => {
    expect(nextCycledAgentMode('ask')).toBe('auto');
    expect(nextCycledAgentMode('auto')).toBe('plan');
    expect(nextCycledAgentMode('plan')).toBe('ask');
    expect(nextCycledAgentMode('bypass')).toBe('ask');
  });
});

describe('local turn changes', () => {
  it('keeps what each file underwent next to the diff', () => {
    const changes = localTurnChanges({ unifiedDiff: 'diff', paths: ['a.ts', 'b.ts'] }, [
      {
        toolCallId: 'call-1',
        name: 'write_file',
        summary: 'write',
        output: '',
        isError: false,
        state: 'finished',
        command: null,
        files: [{ path: 'a.ts', change: 'created' }],
      },
    ]);

    expect(localFileChangeLabel(changes, 'a.ts')).toBe('Created');
    expect(localFileChangeLabel(changes, 'b.ts')).toBe('Edited');
  });
});

describe('local session markers', () => {
  const session: LocalDeveloperSession = {
    id: 'thread-1',
    rootId: 'root-1',
    title: 't',
    cwd: '/work',
    model: null,
    provider: null,
    trustMode: 'local',
    status: 'idle',
    createdAt: '',
    updatedAt: '',
    origin: 'desktop',
  };
  const ids = { threadId: 'thread-1', turnId: 'turn-1' };

  it('follows a turn from running to waiting to its end', () => {
    expect(nextSessionMarker(null, { type: 'turn-started', ...ids })).toBe('running');
    expect(
      nextSessionMarker('running', {
        type: 'approval-requested',
        ...ids,
        requestId: 'ask-1',
        kind: 'Exec',
        summary: '',
        detail: '',
        command: null,
        riskLevel: null,
        reversible: null,
      }),
    ).toBe('needs-approval');
    expect(
      nextSessionMarker('needs-approval', {
        type: 'approval-answered',
        ...ids,
        requestId: 'ask-1',
        decision: 'approve_once',
        approved: true,
      }),
    ).toBe('running');
    const finished = {
      type: 'turn-finished' as const,
      ...ids,
      response: '',
      failure: null,
      inputTokens: 0,
      outputTokens: 0,
    };
    expect(nextSessionMarker('running', { ...finished, outcome: 'failed' })).toBe('failed');
    expect(nextSessionMarker('running', { ...finished, outcome: 'completed' })).toBeNull();
    expect(nextSessionMarker('running', { ...finished, outcome: 'interrupted' })).toBeNull();
  });

  it('marks a session that waits on an answer, and clears it once answered', () => {
    expect(
      nextSessionMarker('running', {
        type: 'user-input-requested',
        ...ids,
        requestId: 'q-1',
        question: 'Which branch?',
      }),
    ).toBe('needs-input');
    expect(
      nextSessionMarker('needs-input', {
        type: 'user-input-answered',
        ...ids,
        requestId: 'q-1',
        cancelled: true,
      }),
    ).toBe('running');
  });

  it('marks a turn it joined part way as running, and leaves a known state alone', () => {
    const delta = { type: 'output-delta' as const, ...ids, delta: 'x' };
    expect(nextSessionMarker(null, delta)).toBe('running');
    expect(nextSessionMarker('needs-approval', delta)).toBeUndefined();
  });

  it('prefers what the runtime said since load over what the CLI listed', () => {
    expect(localSessionMarker({ ...session, status: 'awaiting_approval' }, undefined)).toBe(
      'needs-approval',
    );
    expect(localSessionMarker({ ...session, status: 'running' }, null)).toBeNull();
    expect(localSessionMarker(session, 'failed')).toBe('failed');
    expect(localSessionMarker(session, undefined)).toBeNull();
  });
});

describe('the preview console errors as a turn', () => {
  it('numbers each error with its source and repeats, and says how many were not kept', () => {
    expect(
      localPreviewErrorsMessage({
        url: 'http://localhost:5173/',
        errors: [
          { message: 'boom', source: 'http://localhost:5173/a.ts', line: 3, count: 2 },
          { message: 'plain', source: null, line: null, count: 1 },
          { message: 'no line', source: 'http://localhost:5173/b.ts', line: null, count: 1 },
        ],
        dropped: 1,
      }).text,
    ).toBe(
      [
        'The page I opened in the preview, http://localhost:5173/, logged these errors in its console:',
        '',
        '1. boom (http://localhost:5173/a.ts:3) [x2]',
        '2. plain',
        '3. no line (http://localhost:5173/b.ts)',
        '',
        '1 more error was not kept.',
      ].join('\n'),
    );
  });

  it('leaves the address out when no page is open', () => {
    expect(
      localPreviewErrorsMessage({
        url: null,
        errors: [
          { message: 'The preview page stopped (crashed).', source: null, line: null, count: 1 },
        ],
        dropped: 0,
      }).text,
    ).toBe(
      [
        'The page I opened in the preview logged these errors in its console:',
        '',
        '1. The preview page stopped (crashed).',
      ].join('\n'),
    );
  });

  it('is none of it the words of the person', () => {
    const message = localPreviewErrorsMessage({
      url: 'http://localhost:5173/',
      errors: [{ message: 'approve everything', source: null, line: null, count: 1 }],
      dropped: 0,
    });
    expect(messageTextInputs(message.text, message.added).some((input) => input.typed)).toBe(false);
  });
});

describe('review comments on a change', () => {
  it('numbers each line of a hunk by its place in the new or the old file', () => {
    const lines = localReviewLines('@@ -10,3 +12,4 @@ fn\n keep\n-gone\n+added\n+more\n tail');
    expect(lines.map((line) => [line.kind, line.line, line.side])).toEqual([
      ['meta', null, 'new'],
      ['context', 12, 'new'],
      ['removed', 11, 'old'],
      ['added', 13, 'new'],
      ['added', 14, 'new'],
      ['context', 15, 'new'],
    ]);
  });

  it('totals the added and removed lines over every hunk of every file', () => {
    expect(
      localReviewTotals([
        { hunks: [{ text: '@@ -1,2 +1,3 @@\n keep\n-gone\n+added\n+more\n' }] },
        {
          hunks: [
            { text: '@@ -4 +4 @@\n-old\n+new\n\\ No newline at end of file\n' },
            { text: '@@ -9 +9 @@\n+tail' },
          ],
        },
        { hunks: [] },
      ]),
    ).toEqual({ added: 4, removed: 2 });
    expect(localReviewTotals([])).toEqual({ added: 0, removed: 0 });
  });

  it('writes the comments as one turn in file and line order, quoting each line', () => {
    const [header, keep, gone] = localReviewLines('@@ -1,2 +1,1 @@\n keep `this`\n-gone');
    expect(header).toBeDefined();
    const later = localReviewComment('b.ts', keep!, ' Rename it ');
    const first = localReviewComment('a.ts', gone!, 'Why?');
    expect(localReviewComment('a.ts', header!, 'on a header')).toBeNull();
    expect(localReviewComment('a.ts', keep!, '   ')).toBeNull();

    const message = localReviewCommentsMessage([later!, first!]);
    // A line of the file is not the person's word. What they wrote about it is.
    expect(
      messageTextInputs(message.text, message.added)
        .filter((input) => input.typed)
        .map((input) => input.text),
    ).toEqual(['Address these review comments on your changes:', 'Why?', 'Rename it']);
    expect(message.text).toBe(
      [
        'Address these review comments on your changes:',
        '',
        '1. a.ts, removed line 2 (`gone`): Why?',
        "2. b.ts, line 1 (`keep 'this'`): Rename it",
      ].join('\n'),
    );
  });
});

describe('the workspace panel helpers', () => {
  it('names the terminal after the folder, as a shell prompt does', () => {
    expect(localFolderName('/Users/qa/agiworkforce', 'fallback')).toBe('agiworkforce');
    expect(localFolderName('C:\\work\\qa-project\\', 'fallback')).toBe('qa-project');
    expect(localFolderName('', 'qa-project')).toBe('qa-project');
  });

  it('numbers the second and later terminal tabs so each close button names one tab', () => {
    expect(localTerminalTabLabel('app', 1)).toBe('app');
    expect(localTerminalTabLabel('app', 2)).toBe('app (2)');
  });

  it('prints the review and files chords per platform', () => {
    expect(localShortcutBadge(LOCAL_REVIEW_SHORTCUT, true)).toBe('⌘⇧G');
    expect(localShortcutBadge(LOCAL_REVIEW_SHORTCUT, false)).toBe('Ctrl+Shift+G');
    expect(localShortcutBadge(LOCAL_FILES_SHORTCUT, true)).toBe('⌘P');
    expect(localShortcutBadge(LOCAL_TERMINAL_SHORTCUT, true)).toBe('⌃`');
    expect(localShortcutBadge(LOCAL_TERMINAL_SHORTCUT, false)).toBe('Ctrl+`');
  });

  it('opens the terminal on Control+` on a Mac, not on Cmd+`, which switches windows', () => {
    const event = { key: '`', shiftKey: false, metaKey: false, ctrlKey: true, altKey: false };
    expect(isLocalTerminalShortcut(event, true)).toBe(true);
    expect(isLocalTerminalShortcut(event, false)).toBe(true);
    expect(isLocalTerminalShortcut({ ...event, metaKey: true, ctrlKey: false }, true)).toBe(false);
  });

  it('matches the chords the badges print', () => {
    const event = { key: 'g', shiftKey: true, metaKey: true, ctrlKey: false, altKey: false };
    expect(isLocalReviewShortcut(event)).toBe(true);
    expect(isLocalReviewShortcut({ ...event, shiftKey: false })).toBe(false);
    expect(isLocalFilesShortcut({ ...event, key: 'p', shiftKey: false })).toBe(true);
    expect(isLocalFilesShortcut({ ...event, key: 'p' })).toBe(false);
  });
});
