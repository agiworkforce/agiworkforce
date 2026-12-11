import { describe, expect, it } from 'vitest';
import { parseCloudTaskHandoffQuery, TOOL_APPROVAL_ACTION_LABELS } from '@agiworkforce/types';
import {
  CODE_COPY,
  DEFAULT_CODE_ENVIRONMENT,
  contextWindowLabel,
  continueInVsCodeHref,
  DEFAULT_CODE_FILTERS,
  environmentChipLabel,
  filterAndSortSessions,
  filtersAreDefault,
  formatTokenCount,
  githubAccessAction,
  groupCodeSessions,
  isGitHubAccessReason,
  provisioningSteps,
  sessionTitleMatches,
} from './code-surface';
import type { CloudCodeSession } from '@agiworkforce/types';

describe('formatTokenCount', () => {
  it('reads a small count exactly and a large one in place value', () => {
    expect(formatTokenCount(0)).toBe('0');
    expect(formatTokenCount(999)).toBe('999');
    expect(formatTokenCount(1000)).toBe('1k');
    expect(formatTokenCount(61234)).toBe('61.2k');
    expect(formatTokenCount(1000000)).toBe('1M');
    expect(formatTokenCount(1500000)).toBe('1.5M');
  });

  it('never reads below zero', () => {
    expect(formatTokenCount(-40)).toBe('0');
  });
});

describe('contextWindowLabel', () => {
  it('reads used against the window with a whole percentage', () => {
    expect(contextWindowLabel(61234, 1000000)).toBe('61.2k / 1M (6%)');
    expect(contextWindowLabel(0, 200000)).toBe('0 / 200k (0%)');
  });

  it('stops at a full window rather than reporting more', () => {
    expect(contextWindowLabel(300000, 200000)).toBe('300k / 200k (100%)');
  });
});

describe('code surface approval copy', () => {
  it('refuses an action with the shared verb, never a second spelling', () => {
    expect(CODE_COPY.reject).toBe(TOOL_APPROVAL_ACTION_LABELS.deny);
    expect(CODE_COPY.reject).not.toBe('Reject');
    expect(CODE_COPY.approve).toContain(TOOL_APPROVAL_ACTION_LABELS.approve);
  });
});

describe('environmentChipLabel', () => {
  it('names the environment, and the network level only under Cloud', () => {
    expect(environmentChipLabel('cloud', 'none')).toBe('Cloud · Isolated');
    expect(environmentChipLabel('cloud', 'trusted')).toBe('Cloud · Trusted hosts');
    expect(environmentChipLabel('cloud', 'full')).toBe('Cloud · Full internet');
  });

  it('reads Local alone, since the folder has its own chip', () => {
    expect(environmentChipLabel('local', 'none')).toBe('Local');
    expect(environmentChipLabel('local', 'full')).toBe('Local');
  });

  it('starts on Cloud, so a browser never claims a local environment', () => {
    expect(DEFAULT_CODE_ENVIRONMENT).toBe('cloud');
  });
});

describe('session search', () => {
  const session = (id: string, title: string): CloudCodeSession =>
    ({
      id,
      title,
      networkAccess: 'none',
      createdAt: '2026-10-01T00:00:00Z',
      updatedAt: '2026-10-01T00:00:00Z',
    }) as CloudCodeSession;

  it('matches a title case-insensitively and treats a blank query as no filter', () => {
    expect(sessionTitleMatches('Fix the Login flow', 'login')).toBe(true);
    expect(sessionTitleMatches('Fix the Login flow', '  ')).toBe(true);
    expect(sessionTitleMatches('Fix the Login flow', 'billing')).toBe(false);
  });

  it('keeps only the sessions whose title holds the query', () => {
    const sessions = [session('a', 'Refactor billing'), session('b', 'Fix login')];
    const matched = filterAndSortSessions(sessions, { ...DEFAULT_CODE_FILTERS, query: 'LOGIN' });
    expect(matched.map((item) => item.id)).toEqual(['b']);
  });

  it('leaves the filter menu at its default while only a search is typed', () => {
    expect(filtersAreDefault({ ...DEFAULT_CODE_FILTERS, query: 'login' })).toBe(true);
  });
});

describe('groupCodeSessions', () => {
  const session = (id: string, state: string, archivedAt: string | null = null): CloudCodeSession =>
    ({ id, state, archivedAt }) as CloudCodeSession;

  it('puts open sessions under Ready and failed, closed or archived ones under Idle, keeping order', () => {
    const groups = groupCodeSessions([
      session('a', 'closed'),
      session('b', 'ready'),
      session('c', 'running'),
      session('d', 'failed'),
      session('e', 'ready', '2026-10-01T00:00:00Z'),
      session('f', 'provisioning'),
    ]);
    expect(groups.map((group) => [group.label, group.sessions.map((item) => item.id)])).toEqual([
      ['Ready', ['b', 'c', 'f']],
      ['Idle', ['a', 'd', 'e']],
    ]);
  });

  it('leaves out a group with no sessions', () => {
    expect(groupCodeSessions([session('a', 'ready')]).map((group) => group.id)).toEqual(['ready']);
    expect(groupCodeSessions([])).toEqual([]);
  });
});

describe('continueInVsCodeHref', () => {
  const session = (overrides: Partial<CloudCodeSession>) =>
    ({
      id: 'sess_1',
      title: 'Fix the clock',
      workingBranch: 'agi/fix-clock',
      repositoryUrl: 'https://github.com/Acme/Widgets.git',
      ...overrides,
    }) as CloudCodeSession;

  it('carries the session repository so the editor can find the matching clone', () => {
    const href = continueInVsCodeHref(session({}));
    expect(href).not.toBeNull();
    expect(parseCloudTaskHandoffQuery(new URL(href as string).search)).toMatchObject({
      runId: 'sess_1',
      branch: 'agi/fix-clock',
      repository: 'acme/widgets',
    });
  });

  it('offers no link when the session has no repository or no branch', () => {
    expect(continueInVsCodeHref(session({ repositoryUrl: null }))).toBeNull();
    expect(continueInVsCodeHref(session({ workingBranch: null }))).toBeNull();
  });
});

describe('provisioningSteps', () => {
  const REPOSITORY = 'https://github.com/acme/widgets';
  const base = (overrides: Partial<CloudCodeSession>): CloudCodeSession =>
    ({
      id: 's1',
      title: 'Task',
      repositoryUrl: null,
      runtimeId: null,
      state: 'ready',
      workingBranch: null,
      lastError: null,
      ...overrides,
    }) as CloudCodeSession;
  const outcomes = (session: CloudCodeSession) =>
    provisioningSteps(session).map((step) => `${step.state}:${step.label}`);

  it('lists no agent step for a default session, which runs the built-in agent', () => {
    expect(outcomes(base({}))).toEqual([
      'done:Set up a cloud container',
      'skipped:No repository was attached',
    ]);
  });

  it('lists the chosen agent as started on a session that is running', () => {
    expect(
      outcomes(base({ repositoryUrl: REPOSITORY, runtimeId: 'tpl-codex', workingBranch: 'agi/x' })),
    ).toEqual([
      'done:Set up a cloud container',
      'done:Cloned the repository',
      'done:Started the coding agent',
    ]);
  });

  it('says the clone did not finish when the session failed before its branch was cut', () => {
    expect(
      outcomes(base({ state: 'failed', repositoryUrl: REPOSITORY, runtimeId: 'tpl-codex' })),
    ).toEqual([
      'done:Set up a cloud container',
      'failed:Could not clone the repository',
      'skipped:The coding agent was not started',
    ]);
  });

  it('keeps every step done for a failure after the branch was cut', () => {
    expect(
      outcomes(
        base({
          state: 'failed',
          repositoryUrl: REPOSITORY,
          workingBranch: 'agi/x',
          lastError: 'The sandbox could not be attached',
        }),
      ),
    ).toEqual(['done:Set up a cloud container', 'done:Cloned the repository']);
  });

  it('says the container did not start when no environment could be provisioned', () => {
    expect(
      outcomes(
        base({
          state: 'failed',
          repositoryUrl: REPOSITORY,
          lastError: 'Managed Code environment could not be provisioned',
        }),
      ),
    ).toEqual([
      'failed:Could not set up a cloud container',
      'skipped:The repository was not cloned',
    ]);
  });
});

describe('githubAccessAction', () => {
  it('opens the installation settings in a new tab for a permission refusal', () => {
    expect(githubAccessAction('github_access_review_required')).toEqual({
      label: 'Review GitHub access',
      href: 'https://github.com/settings/installations',
      newTab: true,
    });
  });

  it('reconnects in place for a refused connection', () => {
    expect(githubAccessAction('github_reconnect_required')).toEqual({
      label: 'Reconnect GitHub',
      href: '/api/github/install/start?returnPath=%2Fcode',
      newTab: false,
    });
  });

  it('offers nothing for any other reason', () => {
    expect(githubAccessAction('validation_error')).toBeNull();
    expect(githubAccessAction(undefined)).toBeNull();
  });
});

describe('the access refusals that offer nothing to click', () => {
  it('recognises every reason the server types, and none other', () => {
    for (const reason of [
      'github_reconnect_required',
      'github_access_review_required',
      'github_access_approval_required',
      'github_app_access_unavailable',
    ]) {
      expect(isGitHubAccessReason(reason), reason).toBe(true);
    }
    expect(isGitHubAccessReason('validation_error')).toBe(false);
    expect(isGitHubAccessReason(undefined)).toBe(false);
  });

  it('offers no action when the App itself lacks the access', () => {
    expect(githubAccessAction('github_app_access_unavailable')).toBeNull();
  });

  it('sends an update waiting on the installation to GitHub in a new tab', () => {
    expect(githubAccessAction('github_access_approval_required')).toEqual({
      label: 'Approve updated access',
      href: 'https://github.com/settings/installations',
      newTab: true,
    });
  });
});
